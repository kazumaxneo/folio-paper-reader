import Foundation

struct Passage: Identifiable, Codable, Equatable {
    let id: Int
    let page: Int
    var endPage: Int
    let section: String
    var original: String
    var translation = ""
    var outline = ""
    var isHeading = false
    var isReference = false
    var brief: String?
    var sourceOutline: String?
    var sourceID: Int?
    var canTranslate: Bool { !isHeading && !isReference && !original.isEmpty }
    var pageLabel: String { page == endPage ? "p. \(page)" : "pp. \(page)–\(endPage)" }
}

struct FigureLink: Identifiable, Codable, Equatable {
    let title: String
    let caption: String
    let page: Int
    var id: String { "\(page)-\(title)" }
}

struct Answer: Codable, Identifiable {
    var id = UUID()
    let page: Int
    let question: String
    let text: String
}

struct Paper: Identifiable, Codable {
    var id = UUID()
    var title: String
    var count: Int
    var passages: [Passage]
    var figures: [FigureLink] = []
    var bookmarks: Set<Int> = []
    var answers: [Answer] = []
    var page = 1
    var updated = Date()
    var sample = false
    var extras: StudyData?

    var chapters: [String] {
        var seen = Set<String>()
        return passages.filter(\.canTranslate).map(\.section).filter { seen.insert($0).inserted }
    }
    var translated: Int { passages.filter { $0.canTranslate && !$0.translation.isEmpty }.count }
    var translatable: Int { passages.filter(\.canTranslate).count }
    var summary: LibraryItem {
        .init(id: id, title: title, count: count, translated: translated, total: translatable,
              page: page, updated: updated, sample: sample, stars: bookmarks.count)
    }
}

struct LibraryItem: Codable, Identifiable {
    let id: UUID
    let title: String
    let count, translated, total, page: Int
    let updated: Date
    let sample: Bool
    let stars: Int
}

enum ReadingMode: String, CaseIterable, Identifiable {
    case translation = "訳文", paired = "対訳", original = "原文", bullets = "箇条書き", pdf = "PDF"
    var id: String { rawValue }
}

enum ReadingError: LocalizedError {
    case invalid(String)
    var errorDescription: String? { switch self { case .invalid(let text): return text } }
}

/// Plain text only. PDFKit remains the authority for equations, tables, and figures.
enum PaperParser {
    static let optionalSections: Set<String> = ["謝辞", "著者の貢献", "利益相反", "データの利用", "付記", "巻末の図注"]
    private static let headings: [String: String] = [
        "abstract":"要旨", "summary":"要旨", "要旨":"要旨", "抄録":"要旨", "introduction":"序論", "序論":"序論",
        "background":"背景", "results":"結果", "結果":"結果", "findings":"結果",
        "methods":"方法", "materials and methods":"方法", "materials & methods":"方法",
        "experimental procedures":"方法", "methodology":"方法", "方法":"方法", "材料と方法":"方法",
        "discussion":"考察", "考察":"考察", "results and discussion":"結果と考察",
        "conclusion":"結論", "conclusions":"結論", "結論":"結論",
        "references":"参考文献", "bibliography":"参考文献", "literature cited":"参考文献", "参考文献":"参考文献",
        "acknowledgements":"謝辞", "acknowledgments":"謝辞", "謝辞":"謝辞",
        "author contributions":"著者の貢献", "competing interests":"利益相反", "conflict of interest":"利益相反",
        "data availability":"データの利用", "data availability statement":"データの利用",
        "code availability":"付記", "additional information":"付記", "funding":"付記", "online content":"付記",
        "reporting summary":"付記","ethics declarations":"付記","author information":"付記",
        "figure legends":"巻末の図注", "supplementary information":"付記"
    ]
    static func section(_ text: String) -> String? {
        guard text.count < 66 else { return nil }
        let key = text.lowercased().replacingOccurrences(of: #"^\s*\d+(?:\.\d+)*[.)]?\s+"#, with: "", options: .regularExpression)
        return headings[key.trimmingCharacters(in: CharacterSet(charactersIn: " .:："))]
    }
    private static func has(_ s: String, _ pattern: String) -> Bool {
        s.range(of: pattern, options: .regularExpression) != nil
    }
    private static func finished(_ s: String) -> Bool {
        let tail = String(s.suffix(25))
        return has(tail, #"[.?!。！？][\]"’”)]*$"#)
            && !has(tail, #"(?i)\b(et al|e\.g|i\.e|figs?|dr|no|sp|vs)\.$"#)
    }
    private static func join(_ a: String, _ b: String) -> String {
        if a.isEmpty { return b }
        if a.last == "\u{ad}" { return String(a.dropLast()) + b }
        if a.last == "-", b.first?.isLowercase == true,
           !has(String(a.suffix(12)), #"(?:pre|non|anti|post|well|cross|long|short|high|low)-$"#) {
            return String(a.dropLast()) + b
        }
        let tight = has(String(b.prefix(1)), #"^[.,:;!?、。，）)]"#) || has(String(a.suffix(1)), #"[\p{Han}ぁ-ヾ。！？」-]"#)
        return a + (tight ? "" : " ") + b
    }
    // Some journal templates print the abstract in a larger face without a label.
    // Only infer it if the title block, a prose run and a short final line all agree.
    private static func frontMatter(_ lines:[String]) -> [String] {
        guard lines.count > 15, lines.prefix(6).contains("Article"),
              lines.prefix(4).contains(where:{ has($0,#"(?i)^nature\b.*\|\s*vol"#) }),
              !lines.prefix(45).contains(where:{ section($0) == "要旨" }) else { return lines }
        for start in 4..<min(24,lines.count-6) {
            let run = lines[start..<(start+5)]
            guard run.allSatisfy({ $0.count >= 53 && !$0.contains("✉") }),
                  lines[start].first?.isUppercase == true else { continue }
            let typical = run.map(\.count).sorted()[2]
            for end in (start+5)..<min(start+50,lines.count-1) {
                guard finished(lines[end]), lines[end].count*5 < typical*4,
                      lines[end+1].first?.isUppercase == true else { continue }
                let intro = section(lines[end+1]) == nil ? ["Introduction"] : []
                return ["Abstract"] + Array(lines[start...end]) + intro + Array(lines[(end+1)...])
            }
        }
        return lines
    }
    private static func citationStart(_ s:String) -> Bool {
        has(s,#"^(?:\[\d{1,4}\]|\d{1,4}\.)(?:\s+|$)"#)
    }
    private static func bibliography(_ lines:[String]) -> Int? {
        let numbers = lines.indices.filter { citationStart(lines[$0]) }
        guard numbers.count >= 3 else { return nil }
        for index in numbers.indices.dropLast(2) {
            let start = numbers[index], end = numbers[index+2]
            guard end-start < 18 else { continue }
            let sample = lines[start..<end].joined(separator:" ")
            if has(sample,#"\((?:19|20)\d{2}[a-z]?\)"#) &&
                has(sample,#"(?:et\s+al\.|[A-Z]\p{L}{2,},\s*[A-Z]\.|doi\.org/)"#) { return start }
        }
        return nil
    }
    // Dense, disjoint labels embedded in vector artwork stay in the PDF.
    private static func labels(_ page:[String]) -> Set<Int> {
        var excluded = Set<Int>(), run = [Int]()
        func finish() {
            if run.count >= 10 && run.filter({page[$0].count <= 18}).count*2 >= run.count {
                excluded.formUnion(run)
            }
            run.removeAll(keepingCapacity:true)
        }
        for (i,line) in page.enumerated() where !line.isEmpty {
            if line.count > 38 || section(line) != nil || citationStart(line) ||
                has(line,#"(?i)^(?:fig(?:ure)?\.?|table)\s*\d|[。！？]|\.\s*$"#) { finish() }
            else { run.append(i) }
        }
        finish()
        return excluded
    }
    static func parse(_ pages: [String], title: String) -> Paper {
        var lines = pages.map { $0.split(omittingEmptySubsequences:false,whereSeparator:\.isNewline).map { $0.trimmingCharacters(in: .whitespaces) } }
        if !lines.isEmpty { lines[0] = frontMatter(lines[0]) }
        var margins: [String:Int] = [:]
        for page in lines where page.count >= 6 {
            for s in Set(page.prefix(2) + page.suffix(2)) where s.count > 8 && section(s) == nil {
                margins[s, default:0] += 1
            }
        }
        var parts: [Passage] = [], figures: [FigureLink] = [], sectionName = "本文"
        var text = "", start = 1, last = 1, blank = false
        func flush() {
            if !text.isEmpty {
                parts.append(Passage(id:parts.count, page:start, endPage:last, section:sectionName,
                                     original:text, isReference:sectionName == "参考文献"))
            }
            text = ""
        }
        for (n, linesOnPage) in lines.enumerated() {
            let p = n+1
            let implicitRefs = bibliography(linesOnPage)
            let labelsInPage = labels(linesOnPage)
            let onlyArt = labelsInPage.count > 100 && labelsInPage.count*4 > linesOnPage.count*3 &&
                !linesOnPage.contains(where:{ $0.count >= 64 })
            if onlyArt { continue }
            for (lineIndex, rawLine) in linesOnPage.enumerated() {
                var line = rawLine
                if line.isEmpty { blank = true; continue }
                if labelsInPage.contains(lineIndex) && sectionName != "参考文献" { continue }
                if lineIndex == implicitRefs && sectionName != "参考文献" {
                    flush()
                    sectionName = "参考文献"
                    parts.append(Passage(id:parts.count,page:p,endPage:p,section:sectionName,
                                         original:"References",isHeading:true,isReference:true))
                }
                let edge = lineIndex < 2 || lineIndex >= linesOnPage.count - 2
                if edge && ((margins[line] ?? 0) >= 3 || has(line, #"(?i)^(?:page\s*)?\d{1,5}(?:\s*(?:of|/)\s*\d+)?$|^.{0,75}\|\s*vol(?:ume)?\b.*\d{4}|^article\s+https?://doi\.org/"#)) { continue }
                if p == 1 && (line == title || has(line, #"(?i)^(key\s*words?|index terms)\s*[:：]"#)) { continue }
                let lead = (line.first?.isLowercase == true || !(blank || text.isEmpty || finished(text))) ? nil :
                    line.range(of: #"(?i)^(abstract|summary|要旨|抄録|introduction|discussion|results|conclusions?|methods|references)\s*[.:：—]\s*"#, options: .regularExpression)
                let heading = lead.map { String(line[$0]).trimmingCharacters(in: CharacterSet(charactersIn: " .:：—")) } ?? line
                if let name = section(heading) {
                    flush()
                    sectionName = name
                    parts.append(Passage(id:parts.count, page:p, endPage:p, section:name,
                                         original:heading, isHeading:true, isReference:name == "参考文献"))
                    blank = false
                    if let lead { line = String(line[lead.upperBound...]) } else { continue }
                    if line.isEmpty { continue }
                }
                if has(line,#"(?i)^Extended Data (Fig(?:ure)?\.?|Table)\s+\d+\s*\|"#) && sectionName != "巻末の図注" {
                    flush()
                    sectionName = "巻末の図注"
                }
                let ref = sectionName == "参考文献"
                let caption = line.range(of: #"(?i)^(?:(?:extended data )?(?:fig(?:ure)?\.?|table)|図|表)\s*S?\d{1,3}(?=\s*(?:[|.：:–—]|\s+[A-Z]|$))"#, options: .regularExpression)
                if let hit = caption, !ref {
                    let label = String(line[hit])
                    let link = FigureLink(title:label,caption:line,page:p)
                    if !figures.contains(where: { $0.id == link.id }) { figures.append(link) }
                }
                let newEntry = ref && citationStart(line)
                let end = finished(text)
                if newEntry || (!ref && (caption != nil || (end && (p != last || blank || text.count > 720)))) {
                    flush()
                }
                if text.isEmpty { start = p }
                text = join(text,line)
                last = p
                blank = false
                if text.count > 1_750 && finished(text) && !ref { flush() }
            }
            blank = true
        }
        flush()
        return Paper(title:title,count:pages.count,passages:parts,figures:figures)
    }
}
