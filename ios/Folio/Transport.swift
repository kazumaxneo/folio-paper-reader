import Foundation

struct StudyData: Codable {
    struct Note: Codable {
        let page: Int
        let selection, question, text: String
    }
    var notes = [Note]()
    var bookmarkRows = [Int]()
    var visuals = [Visual]()
    var review = [Evidence]()
}

struct Visual: Codable {
    struct Panel: Codable {
        let label, original, translation: String
        var rect: [Double]?
    }
    struct Pin: Codable {
        let x, y: Double
        let text: String
    }
    let title, kind, base, style: String
    let page, asset: Int
    let panels: [Panel]
    var pins: [Pin]?
}

struct Evidence: Codable {
    let title, question, quote: String
    let page, sourceID: Int
    let figures: [String]
    var analysis = ""
    var note: String?
    var weak: Bool?
    var translated: Bool?
}

// No paths or executable content. Asset 0 is always the source PDF.
struct FolioArchive: Codable {
    let version: Int
    let title: String
    let count, page: Int
    let passages: [Passage]
    let bookmarks: [Int]
    let answers: [Answer]
    let extras: StudyData
    let lengths: [Int]
    static let magic = Data("FOLIO1\r\n".utf8)
    static let invalid = ReadingError.invalid("このFolioファイルは不完全か、対応していない形式です。")
    static func open(_ data: Data) throws -> (Paper, [Range<Int>]) {
        guard data.count >= 12, data.count <= 512 * 1024 * 1024, data.starts(with:magic) else { throw invalid }
        let n = data[8..<12].reversed().reduce(0) { $0 * 256 + Int($1) }
        guard (1...16*1024*1024).contains(n), 12+n <= data.count,
              let book = try? JSONDecoder().decode(Self.self,from:data[12..<12+n]),
              book.version == 1, (1...500).contains(book.count),
              (1...2049).contains(book.lengths.count), book.passages.count <= 30_000,
              book.extras.visuals.count <= 2048, book.extras.review.count <= 6,
              !book.title.isEmpty else { throw invalid }
        let pages = 1...book.count
        guard pages.contains(book.page), book.bookmarks.allSatisfy(pages.contains),
              book.answers.allSatisfy({pages.contains($0.page)}),
              Set(book.answers.map(\.id)).count == book.answers.count,
              book.extras.notes.allSatisfy({pages.contains($0.page)}),
              book.extras.review.allSatisfy({pages.contains($0.page)}),
              book.passages.enumerated().allSatisfy({ idx, p in
                  idx == p.id && pages.contains(p.page) && p.page <= p.endPage && pages.contains(p.endPage)
              }) else { throw invalid }
        var start = 12 + n
        var ranges = [Range<Int>]()
        for (i, size) in book.lengths.enumerated() {
            guard size > 0, size <= (i == 0 ? 128 : 40)*1024*1024, size <= data.count-start else { throw invalid }
            ranges.append(start..<start+size)
            start += size
        }
        guard start == data.count, data[ranges[0]].prefix(1024).range(of:Data("%PDF-".utf8)) != nil else { throw invalid }
        var figures = [FigureLink]()
        for item in book.extras.visuals {
            guard pages.contains(item.page), ranges.indices.contains(item.asset),
                  ["figure","table","supplement","summary"].contains(item.kind),
                  !item.panels.isEmpty, item.panels.count <= 128 else { throw invalid }
            for panel in item.panels {
                if let r = panel.rect {
                    guard r.count == 4, r.allSatisfy({(0...1).contains($0)}),
                          r[2] > 0, r[3] > 0, r[0]+r[2] <= 1.000001, r[1]+r[3] <= 1.000001
                    else { throw invalid }
                }
            }
            if item.kind == "figure" || item.kind == "table" {
                let link = FigureLink(title:item.title,caption:item.panels[0].original,page:item.page)
                if !figures.contains(where:{$0.id == link.id}) { figures.append(link) }
            } else if item.asset == 0 { throw invalid }
        }
        let paper = Paper(title:book.title,count:book.count,passages:book.passages,figures:figures,
                          bookmarks:Set(book.bookmarks),answers:book.answers,page:book.page,extras:book.extras)
        return (paper,ranges)
    }
}

extension Paper {
    func reviewPlan(_ index: Int) -> TaskGroupPlan {
        let cards = evidence
        guard cards.indices.contains(index) else { return .init(paperID:id,kind:.question,parts:[],page:page) }
        let card = cards[index]
        let context = passages.filter { ($0.sourceID ?? $0.id) == card.sourceID && $0.canTranslate }
            .map(\.original).joined(separator:"\n")
        let q = "「\(Paper.prompts[index].0)」の観点で、\(Paper.prompts[index].1) この抜粋から確認できる事実と推測を分け、根拠が足りなければ明記。実験・数値・ページを創作せず、日本語で短く答えてください。"
        let text = String((card.quote + "\n" + context).prefix(3800))
        let request = AIRequest(kind:.question,text:text,question:q)
        return .init(paperID:id,kind:.question,parts:[.init(index:index,calls:[request])],page:card.page)
    }
    static let prompts = [
        ("著者の主張","どの条件で、何が成り立つという主張か。"),
        ("主張を支える結果","比較対象、測定値、差の方向を原図で確認する。"),
        ("データから直接言えないこと","関連と因果、観察範囲と一般化を分けて読めるか。"),
        ("統計解析の注意点","標本数、独立性、効果量、区間推定は十分か。"),
        ("別の解釈","条件の違いや測定上の偏りでも説明できないか。"),
        ("次に必要な検証","どの追加比較が競合する解釈を区別できるか。")
    ]
    var evidence: [Evidence] {
        if let saved = extras?.review, saved.count == Self.prompts.count { return saved }
        let source = passages.filter { $0.canTranslate && !PaperParser.optionalSections.contains($0.section) }
        let patterns = ["示す|を示し|示唆|結論|認めた|suggest|conclud|show that|we found",
                        "増減|差は|有意|減少|増加|[0-9]%|observed|differ|higher|lower|found",
                        "限界|できない|特定でき|不明|cannot|uncertain|limitation",
                        "信頼区間|標本|統計|中央値|反復|繰り返|[Pp]\\s*[<=>]|interval|mean|sample|replicate|\\d+%",
                        "可能性|別の|かもしれ|alternativ|might|could","今後|検証|必要|future|further|needed"]
        let prefer = ["結論|要旨|考察","結果","考察","結果|方法","考察","考察|結論"]
        var used = Set<String>()
        return Self.prompts.enumerated().compactMap { i, pair in
            var best: (p:Passage,quote:String,score:Int,direct:Bool)?
            for p in source {
                let text = p.translation.isEmpty ? p.original : p.translation
                let matching = p.section.range(of:prefer[i],options:.regularExpression) != nil
                let lines = text.replacingOccurrences(of:#"([。！？]|[.!?](?=\s+[A-Z]))"#,with:"$1\n",options:.regularExpression)
                for line in lines.split(separator:"\n") {
                    let quote = String(line.trimmingCharacters(in:.whitespacesAndNewlines).prefix(340))
                    guard !quote.isEmpty else { continue }
                    let direct = quote.range(of:patterns[i],options:[.regularExpression,.caseInsensitive]) != nil
                    let hasData = quote.contains(where:\.isNumber)
                    var score = matching ? (i == 1 ? 8 : 4) : 0
                    if direct { score += 6 }
                    if i == 1 && hasData { score += 4 }
                    if i == 3 && hasData && matching { score += 2 }
                    if used.contains(quote) { score -= 5 }
                    if quote.count < 12 || quote.hasSuffix("?") || quote.hasSuffix("？") { score -= 5 }
                    if score > (best?.score ?? Int.min) { best = (p,quote,score,direct || (i == 1 && hasData && matching)) }
                }
            }
            guard let best else { return nil }
            let (p,quote) = (best.p,best.quote)
            used.insert(quote)
            let matches = figures.filter { link in
                quote.localizedCaseInsensitiveContains(link.title) || p.original.localizedCaseInsensitiveContains(link.title) ||
                p.translation.localizedCaseInsensitiveContains(link.title)
            }
            let targets = matches.map { link in
                extras?.visuals.first(where: { $0.title == link.title && $0.page == link.page })?.base ?? link.id
            }
            return Evidence(title:pair.0,question:pair.1,quote:quote,page:p.page,sourceID:p.sourceID ?? p.id,
                            figures:targets,weak:!best.direct,translated:!p.translation.isEmpty)
        }
    }
}

enum AudioMode: String, CaseIterable {
    case all = "全文", findings = "結果・考察", digest = "約10分の解説"
}
struct SpokenLine: Equatable {
    let page: Int
    let text: String
    var japanese: Bool { text.range(of:"[ぁ-ヿ一-龥]",options:.regularExpression) != nil }
    var seconds: Double {
        japanese ? Double(text.count) / 5.4 : Double(text.split(separator:" ").count) / 2.45
    }
}

extension Paper {
    func script(_ mode: AudioMode) -> [SpokenLine] {
        let main = passages.filter { $0.canTranslate && !PaperParser.optionalSections.contains($0.section) &&
            !["研究資金","申告事項","補足情報","免責事項","巻末の図説明","その他の情報"].contains($0.section) }
        let implicit = !main.contains { $0.section.hasPrefix("結果") } && main.contains { $0.section.hasPrefix("考察") }
        let body = mode == .findings ? main.filter {
            $0.section.range(of:"結果|考察|議論|results?|findings|discussion",options:[.regularExpression,.caseInsensitive]) != nil ||
            (implicit && $0.section.hasPrefix("本文 › "))
        } : main
        func split(_ text: String, _ page: Int) -> [SpokenLine] {
            let value = text.replacingOccurrences(of:#"([。！？]|[.!?](?=\s+[A-Z]))"#,with:"$1\n",options:.regularExpression)
            return value.split(separator:"\n").flatMap { raw -> [SpokenLine] in
                var part = raw.trimmingCharacters(in:.whitespacesAndNewlines)[...]
                var lines = [SpokenLine]()
                while !part.isEmpty {
                    let slice = part.prefix(380)
                    let n = slice.endIndex < part.endIndex ? slice.lastIndex(where:{ $0 == "、" || $0 == " " }).map { part.index(after:$0) } ?? slice.endIndex : slice.endIndex
                    lines.append(.init(page:page,text:String(part[..<n])))
                    part = part[n...]
                }
                return lines
            }
        }
        if mode != .digest {
            return body.flatMap { p in split(p.translation.isEmpty ? p.original : p.translation,p.page) }
        }
        let groups = [
            ("要旨|抄録|序論|背景|abstract|introduction|background","まず、研究の問いです。",95.0),
            ("方法|method","どのように調べたかを確認しましょう。",75.0),
            ("結果|result|finding","次に、報告された結果です。比較対象と数値に注目してください。",215.0),
            ("考察|結論|議論|discussion|conclusion","最後に、著者の解釈と研究の限界を見ていきます。",145.0)
        ]
        var pools = Array(repeating:[SpokenLine](),count:groups.count)
        for p in body {
            let idx = groups.firstIndex { p.section.range(of:$0.0,options:[.regularExpression,.caseInsensitive]) != nil } ?? 2
            let text = [p.brief ?? "", p.outline, p.translation, p.original].first(where:{!$0.isEmpty}) ?? ""
            pools[idx] += split(text.replacingOccurrences(of:#"(?m)^\s*[-•・]\s*"#,with:"",options:.regularExpression),p.page)
        }
        var out = [SpokenLine]()
        // Redistribute unused time to long sections. Sample complete sentences
        // across a section so the final observations can be heard too.
        let durations = pools.map { $0.reduce(0.0) { $0+$1.seconds } }
        var budgets = groups.indices.map { min(groups[$0].2,durations[$0]) }
        let unused = max(0,535-budgets.reduce(0,+))
        let need = durations.reduce(0,+) - budgets.reduce(0,+)
        if need > 0 {
            for i in groups.indices { budgets[i] += min(1,unused/need)*(durations[i]-budgets[i]) }
        }
        for (index,pool) in pools.enumerated() where !pool.isEmpty {
            let intro = index == 2 && pools.indices.allSatisfy({$0 == 2 || pools[$0].isEmpty}) ? "本文の要点を、順にたどりましょう。" : groups[index].1
            out.append(SpokenLine(page:pool[0].page,text:intro))
            let budget = budgets[index]
            var elapsed = 0.0, used = 0.0
            for line in pool {
                let duration = line.seconds
                if used <= elapsed * budget / max(0.1,durations[index]) + 0.01 && used+duration <= budget+0.01 {
                    out.append(line)
                    used += duration
                }
                elapsed += duration
            }
        }
        return out
    }
}
