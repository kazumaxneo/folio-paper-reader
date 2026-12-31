import Foundation
import SwiftUI
import PDFKit
import UniformTypeIdentifiers

enum Documents {
    static var root: URL {
        URL.applicationSupportDirectory.appending(path: "Folio", directoryHint: .isDirectory)
    }
    static func file(_ id: UUID, ext: String) -> URL {
        root.appending(path: id.uuidString).appendingPathExtension(ext)
    }
    static func prepare() throws {
        var url = root
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        var options = URLResourceValues()
        options.isExcludedFromBackup = true
        try url.setResourceValues(options)
    }
    static func save(_ paper: Paper) throws {
        try JSONEncoder().encode(paper).write(to: file(paper.id, ext: "json"),
            options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    static func load(_ id: UUID) throws -> Paper {
        try JSONDecoder().decode(Paper.self, from: Data(contentsOf: file(id, ext: "json")))
    }
    static func all() throws -> [LibraryItem] {
        try prepare()
        let paths = try FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)
        return paths.filter { $0.pathExtension == "json" }.compactMap { url in
            guard let id = UUID(uuidString: url.deletingPathExtension().lastPathComponent) else { return nil }
            return try? load(id).summary
        }.sorted { $0.updated > $1.updated }
    }
    static func remove(_ id: UUID) throws {
        for ext in ["pdf", "json"] {
            let path = file(id, ext: ext)
            if FileManager.default.fileExists(atPath: path.path) { try FileManager.default.removeItem(at: path) }
        }
    }
    static func read(_ url: URL) throws -> Paper {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        guard size <= 64 * 1024 * 1024 else { throw ReadingError.invalid("64 MB 以下のPDFを選んでください。") }
        guard let pdf = PDFDocument(url: url), pdf.pageCount > 0 else {
            throw ReadingError.invalid("PDFを開けません。端末に保存してから再度お試しください。")
        }
        guard !pdf.isLocked else { throw ReadingError.invalid("パスワード保護を解除したPDFを選んでください。") }
        guard pdf.pageCount <= 500 else { throw ReadingError.invalid("500ページ以内のPDFを選んでください。") }
        let meta = (pdf.documentAttributes?[PDFDocumentAttribute.titleAttribute] as? String)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let title = meta.isEmpty || meta == "Untitled" ? url.deletingPathExtension().lastPathComponent : meta
        var pages = [String](), bytes = 0
        for index in 0..<pdf.pageCount {
            let page = autoreleasepool { pdf.allowsCopying ? pdf.page(at: index)?.string ?? "" : "" }
            bytes += page.utf8.count
            guard bytes <= 4_000_000 else { throw ReadingError.invalid("テキストが長いため、PDFを分割してください。") }
            pages.append(page)
        }
        let paper = PaperParser.parse(pages, title: title)
        try prepare()
        let dest = file(paper.id, ext: "pdf")
        try FileManager.default.copyItem(at: url, to: dest)
        do {
            try FileManager.default.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
                                                   ofItemAtPath: dest.path)
            try save(paper)
        } catch { try? remove(paper.id); throw error }
        return paper
    }
    @MainActor static func demo() throws -> Paper {
        let title = "Reading the night sky"
        let pages = [
            "Abstract\nHow does light affect our view of the stars? In this fictional example we compared the same patch of sky from three sites.\n\nIntroduction\nWe counted the stars visible to the naked eye at each site on the same night.",
            "Results\nWe saw 23 stars on the hill, 18 in the park and 11 in the city centre. The difference between the hill and the city centre was 12 stars.\n\nDiscussion\nThe sky appeared brighter in the city. A single night cannot establish the cause of the difference.\n\nReferences\n1. Folio demo. Illustrative data only."
        ]
        let translations = [
            "光は星の見え方にどう影響するのか。この架空の例では、3地点から空の同じ範囲を観察して比較した。",
            "同じ夜に、それぞれの場所で肉眼で見える星を数えた。",
            "丘では23個、公園では18個、市街地では11個の星が見えた。丘と市街地の差は12個だった。",
            "市街地の空はより明るく見えた。1晩の観察だけでは、差が生じた原因を特定できない。"
        ]
        var paper = PaperParser.parse(pages, title: title)
        paper.sample = true
        for (n, i) in paper.passages.indices.filter({ paper.passages[$0].canTranslate }).enumerated()
            where n < translations.count {
            paper.passages[i].translation = translations[n]
            paper.passages[i].outline = n == 2 ? "• 丘で23個、公園で18個、市街地で11個。\n• 丘と市街地の差は12個。" : "• " + translations[n]
        }
        let data = UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: 425, height: 620)).pdfData { context in
            for (n, page) in pages.enumerated() {
                context.beginPage()
                let teal = UIColor(red: 0.06, green: 0.38, blue: 0.34, alpha: 1)
                ("FOLIO     /     SAMPLE                                   0\(n + 1)" as NSString).draw(at: CGPoint(x: 32, y: 36),
                    withAttributes: [.font: UIFont.boldSystemFont(ofSize: 12), .foregroundColor: teal])
                (title as NSString).draw(at: CGPoint(x: 32, y: 80),
                    withAttributes: [.font: UIFont(name: "Georgia-Bold", size: 26) ?? UIFont.boldSystemFont(ofSize: 26), .foregroundColor: UIColor.black])
                (page as NSString).draw(in: CGRect(x: 32, y: 142, width: 360, height: 340),
                    withAttributes: [.font: UIFont(name: "Georgia", size: 16) ?? UIFont.systemFont(ofSize: 16), .foregroundColor: UIColor.black])
                if n == 1 {
                    for (row, name) in ["Hill", "Park", "City"].enumerated() {
                        let y = CGFloat(455 + row * 32), value = [23,18,11][row]
                        ("\(name)   \(value)" as NSString).draw(at: CGPoint(x: 32, y: y), withAttributes: [.foregroundColor: UIColor.black])
                        teal.setFill()
                        UIRectFill(CGRect(x: 115, y: y, width: CGFloat(value * 11), height: 14))
                    }
                }
            }
        }
        try prepare()
        try data.write(to: file(paper.id, ext: "pdf"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        try save(paper)
        return paper
    }
}

@MainActor final class Shelf: ObservableObject {
    @Published var items = [LibraryItem]()
    @Published var selected: Paper?
    @Published var working = false
    @Published var error: String?
    func refresh() {
        do { items = try Documents.all() } catch { self.error = error.localizedDescription }
    }
    func open(_ id: UUID) {
        do { selected = try Documents.load(id) } catch { self.error = error.localizedDescription }
    }
    func importPDF(_ url: URL) {
        guard !working else { return }
        working = true
        Task {
            defer { working = false }
            do {
                let paper = try await Task.detached(priority: .userInitiated) { try Documents.read(url) }.value
                refresh()
                selected = paper
            } catch { self.error = error.localizedDescription }
        }
    }
    func sample() {
        if let item = items.first(where: \.sample) { open(item.id); return }
        do { selected = try Documents.demo(); refresh() } catch { self.error = error.localizedDescription }
    }
    func delete(_ id: UUID) {
        do { try Documents.remove(id); refresh() } catch { self.error = error.localizedDescription }
    }
}

#if DEBUG && targetEnvironment(simulator)
// Exercise PDFKit and disk persistence across two clean launches without a provider request.
extension Shelf {
    func importCheck() {
        do {
            let sample = try Documents.demo()
            var copy = try Documents.read(Documents.file(sample.id, ext:"pdf"))
            try Documents.remove(sample.id)
            precondition(copy.count == 2 && copy.translatable >= 4)
            precondition(copy.chapters.contains("要旨") && copy.chapters.contains("結果"))
            let plan = TaskGroupPlan.make(.translate,for:copy,sections:["結果"],onlyPage:false,brief:false)
            precondition(plan.parts.count == 1 && plan.calls[0].text.contains("23") && plan.reserve < 250_000)
            let result = plan.parts[0].index
            copy.title = sample.title
            copy.page = 2
            copy.bookmarks = [2]
            copy.passages[result].translation = "丘では23個、公園では18個、市街地では11個の星が見えた。"
            copy.answers = [Answer(page:2,question:"サンプルの丘と市街地で星の数はどう違う？",text:"丘では23個、市街地では11個でした。差は12個です。")]
            try Documents.save(copy)
            UserDefaults.standard.set(copy.id.uuidString,forKey:"TestPaper")
            selected = copy
        } catch { fatalError("Sample import failed: \(error)") }
    }
    func reopenCheck() {
        do {
            let id = UUID(uuidString:UserDefaults.standard.string(forKey:"TestPaper")!)!
            let value = try Documents.load(id)
            precondition(items.contains { $0.id == id && $0.page == 2 && $0.stars == 1 && $0.translated == 1 })
            precondition(value.answers.first?.page == 2 && value.bookmarks == [2])
            precondition(PDFDocument(url:Documents.file(id,ext:"pdf"))?.pageCount == 2)
            selected = value
            let demo = try Documents.demo()
            try Documents.remove(demo.id)
            precondition(!FileManager.default.fileExists(atPath:Documents.file(demo.id,ext:"pdf").path))
            try Data("ok".utf8).write(to:URL.documentsDirectory.appending(path:"FolioCheck"))
        } catch { fatalError("Persistence test failed: \(error)") }
    }
}
#endif
