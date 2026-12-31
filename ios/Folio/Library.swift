import Foundation
import SwiftUI
import PDFKit
import UniformTypeIdentifiers
import ImageIO

extension UTType {
    static let folioPaper = UTType(exportedAs:"org.folioreader.paper.archive",conformingTo:.data)
}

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
        for ext in ["pdf", "json", "images"] {
            let path = file(id, ext: ext)
            if FileManager.default.fileExists(atPath: path.path) { try FileManager.default.removeItem(at: path) }
        }
    }
    static func read(_ url: URL) throws -> Paper {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        if url.pathExtension.lowercased() == "folio" {
            guard size > 0, size <= 512 * 1024 * 1024 else { throw ReadingError.invalid("512 MB 以下のFolioファイルを選んでください。") }
            return try restore(Data(contentsOf:url,options:.mappedIfSafe))
        }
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
    static func image(_ id: UUID, _ n: Int) -> URL {
        file(id,ext:"images").appending(path:String(n))
    }
    static func restore(_ data: Data) throws -> Paper {
        let (paper,ranges) = try FolioArchive.open(data)
        try prepare()
        do {
            let pdfURL = file(paper.id,ext:"pdf")
            try data[ranges[0]].write(to:pdfURL,options:[.atomic,.completeFileProtectionUntilFirstUserAuthentication])
            guard let doc = PDFDocument(url:pdfURL), !doc.isLocked, doc.pageCount == paper.count else { throw FolioArchive.invalid }
            try FileManager.default.createDirectory(at:file(paper.id,ext:"images"),withIntermediateDirectories:true)
            for i in ranges.indices.dropFirst() {
                try autoreleasepool {
                    let img = data[ranges[i]]
                    guard let source = CGImageSourceCreateWithData(img as CFData,nil),
                          let type = CGImageSourceGetType(source) as String?,
                          [UTType.png.identifier,UTType.jpeg.identifier,UTType.webP.identifier].contains(type),
                          let meta = CGImageSourceCopyPropertiesAtIndex(source,0,nil) as? [CFString: Any],
                          let w = meta[kCGImagePropertyPixelWidth] as? Int,
                          let h = meta[kCGImagePropertyPixelHeight] as? Int,
                          (1...32000).contains(w), (1...32000).contains(h), w*h <= 80_000_000 else { throw FolioArchive.invalid }
                    try img.write(to:image(paper.id,i),options:[.atomic,.completeFileProtectionUntilFirstUserAuthentication])
                }
            }
            try save(paper)
            return paper
        } catch { try? remove(paper.id); throw error }
    }
    @MainActor static func demo() throws -> Paper {
        let title = "Reading the night sky"
        let pages = [
            "Abstract\nIn this fictional example, the observations suggest that fewer stars were visible under the brighter city sky.\n\nIntroduction\nWe counted the stars visible to the naked eye in the same patch of sky at three sites on the same night. Each site was sampled only once.",
            "Results\nWe saw 23 stars on the hill, 18 in the park and 11 in the city centre (Fig. 1). The hill and the city centre differed by 12 stars.\n\nDiscussion\nA single night cannot establish the cause of the difference. Clouds might also affect visibility. Further observations on nights with similar cloud cover are needed.\n\nReferences\n1. Folio demo. Illustrative data only."
        ]
        let translations = [
            "この架空の観察例は、空が明るい市街地では見える星が少ないことを示唆している。",
            "同じ夜に3地点から空の同じ範囲を見て、肉眼で見える星を数えた。各地点での観察は1回だけで、反復はない。",
            "丘では23個、公園では18個、市街地では11個の星が見えた（図1）。丘と市街地で見えた星の数は12個違った。",
            "1晩の観察だけでは、差が生じた原因を特定できない。雲の量も星の見え方に影響した可能性がある。雲の量が同程度の夜に、さらに観察を重ねる必要がある。"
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
        let caption = "同じ晩に見えた星の数を、丘・公園・市街地の順に比較します。棒が長いほど、肉眼で見えた星が多い地点です。"
        let panels = [Visual.Panel(label:"全体",original:"Visible stars",translation:caption,rect:[0.04,0.67,0.92,0.27]),
                      .init(label:"a",original:"Hill and Park",translation:"丘は23個、公園は18個。差は5個です。",rect:[0.04,0.70,0.90,0.14]),
                      .init(label:"b",original:"City",translation:"市街地では11個。1晩だけの観察で原因までは特定できません。",rect:[0.04,0.82,0.90,0.09])]
        paper.extras = StudyData(visuals:[Visual(title:"図1",kind:"figure",base:"fig1",style:"原図",page:2,asset:0,panels:panels)])
        paper.figures = [FigureLink(title:"図1",caption:caption,page:2)]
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
                if selected == nil { selected = paper }
                else { error = "「\(paper.title)」をライブラリに追加しました。" }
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
            let pdf = try Data(contentsOf:Documents.file(sample.id,ext:"pdf"))
            let png = PDFDocument(data:pdf)!.page(at:1)!.thumbnail(of:CGSize(width:425,height:620),for:.cropBox).pngData()!
            var study = sample.extras!
            study.review = sample.evidence
            precondition(Set(study.review.map(\.quote)).count == 6)
            precondition(study.review[1].page == 2 && study.review[1].figures == ["fig1"] && study.review[1].quote.contains("23"))
            study.visuals.append(Visual(title:"詳解",kind:"supplement",base:"fig1",style:"テスト",page:2,asset:1,panels:study.visuals[0].panels))
            let transfer = FolioArchive(version:1,title:sample.title,count:2,page:2,passages:sample.passages,bookmarks:[2],answers:[],extras:study,lengths:[pdf.count,png.count])
            let header = try JSONEncoder().encode(transfer)
            var packet = FolioArchive.magic
            withUnsafeBytes(of:UInt32(header.count).littleEndian) { packet.append(contentsOf:$0) }
            packet.append(header); packet.append(pdf); packet.append(png)
            let restored = try Documents.restore(packet)
            let stored = try Documents.load(restored.id)
            precondition(stored.bookmarks == [2] && stored.page == 2 && stored.extras?.visuals.count == 2)
            precondition(stored.translated == 4 && stored.evidence.count == 6 && stored.script(.findings).count >= 2)
            let storedImage = try Data(contentsOf:Documents.image(stored.id,1))
            precondition(storedImage == png)
            try Documents.remove(stored.id)
            precondition(!FileManager.default.fileExists(atPath:Documents.image(stored.id,1).path))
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
