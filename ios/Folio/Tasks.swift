import Foundation

enum ServiceAddress {
    static func parse(_ raw: String) -> URL? {
        let clean = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard clean.range(of: #"^https://(?:[a-z0-9][a-z0-9-]*\.)+chatgpt\.site/?$"#, options: .regularExpression) != nil else { return nil }
        return URL(string: clean.hasSuffix("/") ? clean : clean + "/")
    }
}

enum OperationKind: String, Codable {
    case translate, outline, question
    var title: String {
        switch self {
        case .translate: return "翻訳"
        case .outline: return "箇条書き"
        case .question: return "質問"
        }
    }
}

struct AIRequest: Codable, Equatable {
    let kind: OperationKind
    let text: String
    var question = ""
    var shortened = false

    // In millionths of a US dollar. The API gateway enforces the same reservation.
    var reserve: Int {
        let input = text.utf8.count + question.utf8.count + 1024
        return (3 * input + 3) / 4 + 4_096 * 9 / 2
    }
}

struct TaskGroupPlan {
    struct Part {
        let index: Int
        let calls: [AIRequest]
    }
    let paperID: UUID
    let kind: OperationKind
    let parts: [Part]
    let page: Int
    var calls: [AIRequest] { parts.flatMap(\.calls) }
    var reserve: Int { calls.reduce(0) { $0 + $1.reserve } }
    var bytes: Int { calls.reduce(0) { $0 + $1.text.utf8.count + $1.question.utf8.count } }
    static func dollars(_ amount: Int) -> String {
        String(format:"$%.3f",locale:Locale(identifier:"en_US_POSIX"), Double((amount + 999) / 1000) / 1000)
    }

    static func chunks(_ value: String) -> [String] {
        var result: [String] = [], remaining = value[...]
        while !remaining.isEmpty {
            var n = 0, end = remaining.startIndex, sentence: String.Index?, space: String.Index?
            for i in remaining.indices {
                let c = remaining[i]
                n += c.utf8.count
                if n > 3000 { break }
                end = remaining.index(after:i)
                if c.isWhitespace { space = end }
                if "。！？\n".contains(c) || (".!?".contains(c) && end < remaining.endIndex && remaining[end].isWhitespace) {
                    sentence = end
                }
            }
            if end == remaining.startIndex { end = remaining.index(after:end) }
            let cut = end == remaining.endIndex ? end : (sentence ?? space ?? end)
            let part = remaining[..<cut].trimmingCharacters(in:.whitespacesAndNewlines)
            if !part.isEmpty { result.append(part) }
            remaining = remaining[cut...]
        }
        return result
    }

    static func make(_ kind: OperationKind, for paper: Paper, sections: Set<String>,
                     onlyPage: Bool, brief: Bool, question: String = "") -> TaskGroupPlan {
        let available = paper.passages.filter { p in
            p.canTranslate && (!onlyPage || (p.page...p.endPage).contains(paper.page)) && sections.contains(p.section)
        }
        var parts: [Part] = []
        if kind == .question {
            let question = question.trimmingCharacters(in:.whitespacesAndNewlines)
            let context = available.map(\.original).joined(separator:"\n\n")
            if !question.isEmpty && !context.isEmpty {
                let request = AIRequest(kind:kind,text:String(context.prefix(4200)),question:question)
                parts.append(Part(index:-1,calls:[request]))
            }
        } else {
            for p in available {
                if kind == .translate && !p.translation.isEmpty { continue }
                if kind == .outline && (!p.outline.isEmpty || p.translation.isEmpty) { continue }
                let text = kind == .translate ? p.original : p.translation
                let calls = chunks(text).map { AIRequest(kind:kind,text:$0,shortened:brief) }
                if !calls.isEmpty { parts.append(Part(index:p.id,calls:calls)) }
            }
        }
        return .init(paperID:paper.id,kind:kind,parts:parts,page:paper.page)
    }
}
