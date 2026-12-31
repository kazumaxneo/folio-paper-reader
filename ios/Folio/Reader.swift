import SwiftUI
import PDFKit

enum ReaderTool: String, Identifiable {
    case index, settings, tasks, chat, visuals, listen, review, notes, evaluate
    var id: String { rawValue }
}

@MainActor final class Reading: ObservableObject {
    @Published var paper: Paper
    @Published var mode: ReadingMode
    @Published var panel: ReaderTool?
    @Published var error: String?
    @Published var running = false
    @Published var progress = ""
    @Published var stopping = false
    var focusFigure: String?
    @Published var paragraph: Int?
    var facet = 0
    let document: PDFDocument?
    init(_ paper: Paper) {
        self.paper = paper
        document = PDFDocument(url: Documents.file(paper.id, ext: "pdf"))
        mode = paper.passages.isEmpty ? .pdf : paper.translated > 0 ? .translation : .original
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-folio-pdf") { mode = .pdf }
        if ProcessInfo.processInfo.arguments.contains("-folio-translate") { panel = .tasks }
        if ProcessInfo.processInfo.arguments.contains("-folio-ask") { panel = .chat }
        if ProcessInfo.processInfo.arguments.contains("-folio-visuals") { panel = .visuals }
        if ProcessInfo.processInfo.arguments.contains("-folio-review") { panel = .review }
        if ProcessInfo.processInfo.arguments.contains("-folio-listen") { panel = .listen }
        #endif
    }
    func save() {
        paper.updated = Date()
        do { try Documents.save(paper) } catch { self.error = "保存できません。端末の空き容量をご確認ください。" }
    }
    func jump(_ page: Int, showPDF: Bool = false) {
        if showPDF { mode = .pdf }
        guard (1...paper.count).contains(page), page != paper.page else { return }
        paper.page = page
        save()
    }
    func star() {
        if !paper.bookmarks.insert(paper.page).inserted {
            paper.bookmarks.remove(paper.page)
            let removed = Set(pagePassages.compactMap(\.sourceID))
            paper.extras?.bookmarkRows.removeAll(where:removed.contains)
        }
        save()
    }
    var pagePassages: [Passage] { paper.passages.filter { $0.page == paper.page } }
    func reveal(_ passage: Passage) {
        if mode == .pdf { mode = .translation }
        jump(passage.page)
        paragraph = passage.id
        panel = nil
    }
    var previous: Passage? { paper.passages.first { $0.page < paper.page && $0.endPage >= paper.page } }
    func run(_ plan: TaskGroupPlan, using cloud: CloudSession, limit: Int) {
        guard !running, plan.paperID == paper.id, plan.reserve <= limit, plan.reserve <= cloud.remaining,
              !plan.calls.isEmpty, cloud.ready else { return }
        stopping = false
        running = true
        progress = "\(plan.kind.title) · 0 / \(plan.calls.count)"
        panel = nil
        Task {
            defer { running = false; stopping = false; progress = "" }
            var done = 0
            do {
                for part in plan.parts {
                    var results = [String]()
                    for request in part.calls {
                        if stopping { return }
                        results.append(try await cloud.complete(request))
                        done += 1
                        progress = "\(plan.kind.title) · \(done) / \(plan.calls.count)"
                    }
                    switch plan.kind {
                    case .translate:
                        paper.passages[part.index].translation = results.joined()
                        mode = .translation
                    case .outline:
                        paper.passages[part.index].outline = results.joined(separator:"\n")
                        mode = .bullets
                    case .question:
                        paper.answers.append(Answer(page:plan.page,question:part.calls[0].question,text:results[0]))
                        if part.index >= 0 {
                            var study = paper.extras ?? StudyData()
                            study.review = paper.evidence
                            if study.review.indices.contains(part.index) { study.review[part.index].analysis = results[0] }
                            paper.extras = study
                            panel = .review
                        } else { panel = .chat }
                    }
                    save()
                    if error != nil || stopping { return }
                }
                if plan.kind != .question, let first = plan.parts.first,
                   !plan.parts.contains(where: { paper.passages[$0.index].page == paper.page }) {
                    jump(paper.passages[first.index].page)
                }
            } catch { self.error = error.localizedDescription }
        }
    }
}

struct ReaderScreen: View {
    @StateObject private var reading: Reading
    @Environment(\.dismiss) private var dismiss
    @ScaledMetric private var textScale = 1.0
    @AppStorage("readingSize") private var size = 18.0
    init(paper: Paper) { _reading = StateObject(wrappedValue: Reading(paper)) }
    var body: some View {
        NavigationStack {
            VStack(spacing:0) {
                ReaderBar(reading:reading, close:{ reading.save(); if reading.error == nil { dismiss() } })
                Picker("表示", selection:$reading.mode) {
                    ForEach(ReadingMode.allCases) { mode in Text(mode.rawValue).tag(mode) }
                }.pickerStyle(.segmented).padding(.horizontal,14).padding(.bottom,12)
                HStack(spacing:0) {
                    tool(.visuals,"図を読む","photo.on.rectangle")
                    tool(.listen,"聞く","headphones")
                    tool(.review,"批判的に読む","list.bullet.clipboard")
                    tool(.notes,"メモ","note.text")
                }.padding(.horizontal,12).padding(.top,-8)
                ProgressView(value:Double(reading.paper.page),total:Double(reading.paper.count)).tint(.ink)
                if reading.mode == .pdf {
                    if let document = reading.document {
                        PaperPDF(document:document, page:reading.paper.page, changed:{ reading.jump($0) })
                    } else { ContentUnavailableView("原本がありません",systemImage:"doc.badge.ellipsis") }
                } else {
                    ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment:.leading,spacing:18) {
                            if reading.paper.page == 1 {
                                Text(reading.paper.title).font(.system(.title,design:.serif,weight:.bold))
                                    .fixedSize(horizontal:false,vertical:true)
                                if reading.paper.sample {
                                    Label("サンプル  ·  架空の観測データ",systemImage:"moon.stars")
                                        .font(.footnote).foregroundStyle(.secondary)
                                }
                                Divider()
                            }
                            if let prior = reading.previous {
                                Button("前の段落を読む  \(prior.pageLabel)") { reading.jump(prior.page) }.font(.footnote)
                            }
                            if reading.pagePassages.isEmpty && reading.previous == nil {
                                ContentUnavailableView("本文を抽出できません",systemImage:"doc.viewfinder",description:Text("図やスキャンは原本で確認できます。"))
                                Button("PDFを開く") { reading.mode = .pdf }.buttonStyle(.bordered)
                            }
                            ForEach(reading.pagePassages) { p in
                                PassageView(p:p, mode:reading.mode, size:size*textScale)
                                    .id(p.id)
                            }
                            if reading.paper.page < reading.paper.count {
                                Button { reading.jump(reading.paper.page+1) } label: {
                                    Label("次のページ",systemImage:"arrow.down").frame(maxWidth:.infinity,minHeight:48)
                                }.buttonStyle(.bordered)
                            }
                        }.padding(.horizontal,21).padding(.vertical,22)
                    }.id("\(reading.mode.rawValue)-\(reading.paper.page)").frame(maxWidth:.infinity,maxHeight:.infinity)
                        .onChange(of:reading.paragraph,initial:true) {
                            if let target = reading.paragraph {
                                DispatchQueue.main.async { proxy.scrollTo(target,anchor:.top); reading.paragraph = nil }
                            }
                        }
                    }
                }
                if reading.running {
                    HStack {
                        ProgressView()
                        Text(reading.progress).font(.footnote.monospacedDigit())
                        Spacer()
                        Button(reading.stopping ? "停止中" : "停止") { reading.stopping = true }.disabled(reading.stopping)
                    }.padding(.horizontal).padding(.vertical,8).background(.thinMaterial)
                }
                bottomBar
            }.background(Color.sheet.ignoresSafeArea()).toolbar(.hidden,for:.navigationBar)
                .sheet(item:$reading.panel) { tool in
                    switch tool {
                    case .index: PaperIndex(reading:reading)
                    case .settings: SettingsScreen()
                    case .tasks: ActionScreen(reading:reading, asking:false)
                    case .chat: ActionScreen(reading:reading, asking:true)
                    case .visuals: VisualReader(reading:reading)
                    case .listen: ListeningView(reading:reading)
                    case .review: EvidenceView(reading:reading)
                    case .evaluate: ActionScreen(reading:reading, asking:true,reviewing:true)
                    case .notes: StudyNotes(reading:reading)
                    }
                }
                .alert("処理を確認",isPresented:Binding(get:{reading.error != nil},set:{ if !$0 {reading.error = nil} })) {
                    Button("閉じる",role:.cancel) {}
                } message:{Text(reading.error ?? "")}
        }.interactiveDismissDisabled(reading.running)
    }
    private func tool(_ type: ReaderTool, _ name: String, _ icon: String) -> some View {
        Button { reading.panel = type } label: {
            Label(name,systemImage:icon).font(.caption.weight(.semibold)).lineLimit(1)
                .minimumScaleFactor(0.75).frame(maxWidth:.infinity,minHeight:44)
        }
    }
    private var bottomBar: some View {
        HStack(spacing:12) {
            Button { reading.panel = .tasks } label: {
                Label("翻訳・箇条書き",systemImage:"character.book.closed")
                    .frame(maxWidth:.infinity,minHeight:46)
                    .background(Color.ink,in:RoundedRectangle(cornerRadius:14))
                    .foregroundStyle(Color.sheet)
            }.disabled(reading.running).accessibilityIdentifier("tasks")
            Button { reading.panel = .chat } label: {
                Label("先生に質問",systemImage:"bubble.left.and.bubble.right")
                    .frame(maxWidth:.infinity,minHeight:46)
                    .background(Color.ink.opacity(0.11),in:RoundedRectangle(cornerRadius:14))
            }.disabled(reading.running).accessibilityIdentifier("teacher")
        }.font(.subheadline.weight(.semibold)).minimumScaleFactor(0.75)
            .padding(.horizontal,14).padding(.vertical,10).background(.regularMaterial)
    }
}

private struct ReaderBar: View {
    @ObservedObject var reading: Reading
    let close: () -> Void
    var body: some View {
        HStack(spacing:1) {
            Button(action:close) { Image(systemName:"chevron.left").frame(width:40,height:44) }
                .accessibilityLabel("ライブラリへ").disabled(reading.running)
            Spacer()
            Button { reading.jump(reading.paper.page - 1) } label:{
                Image(systemName:"arrow.left").frame(width:40,height:44)
            }.accessibilityLabel("前のページ").disabled(reading.paper.page == 1)
            Button { reading.panel = .index } label:{
                HStack(spacing:6) {
                    Image(systemName:"list.bullet")
                    Text("\(reading.paper.page) / \(reading.paper.count)").font(.subheadline.monospacedDigit().weight(.semibold))
                }.frame(minHeight:44)
            }.accessibilityLabel("目次・図表・しおり").accessibilityIdentifier("index")
            Button { reading.jump(reading.paper.page + 1) } label:{
                Image(systemName:"arrow.right").frame(width:40,height:44)
            }.accessibilityLabel("次のページ").disabled(reading.paper.page == reading.paper.count)
            Spacer()
            Button { reading.star() } label:{
                Image(systemName:reading.paper.bookmarks.contains(reading.paper.page) ? "bookmark.fill" : "bookmark").frame(width:40,height:44)
            }.accessibilityLabel("しおりを切り替える")
            Menu {
                Button("目次と図表",systemImage:"list.bullet") { reading.panel = .index }
                Button("設定",systemImage:"gearshape") { reading.panel = .settings }.disabled(reading.running)
                ShareLink(item: Documents.file(reading.paper.id,ext:"pdf")) { Label("原本PDFを共有",systemImage:"square.and.arrow.up") }
                if reading.paper.translated > 0 {
                    ShareLink(item:reading.paper.readableText) { Label("訳文を共有",systemImage:"text.quote") }
                }
            } label: { Image(systemName:"ellipsis.circle").frame(width:40,height:44) }.accessibilityLabel("その他")
        }.padding(.horizontal,9).padding(.vertical,4)
    }
}

private struct PassageView: View {
    let p: Passage
    let mode: ReadingMode
    let size: CGFloat
    var body: some View {
        if p.isHeading {
            Text(p.original).font(.system(size:size*1.32,weight:.bold,design:.serif)).padding(.top,10)
                .foregroundStyle(Color.ink).accessibilityAddTraits(.isHeader)
        } else {
            VStack(alignment:.leading,spacing:12) {
                if p.isReference || mode == .original {
                    source
                } else if mode == .paired {
                    source.foregroundStyle(.secondary)
                    Divider()
                    if p.translation.isEmpty { tag("未翻訳") } else { bodyText(p.translation) }
                } else if mode == .bullets && !p.outline.isEmpty {
                    bodyText(p.outline)
                    if let brief = p.brief, !brief.isEmpty {
                        DisclosureGroup("短く整理した版") { bodyText(brief) }
                    }
                } else if mode == .bullets, let original = p.sourceOutline, !original.isEmpty {
                    bodyText(original)
                } else {
                    if p.translation.isEmpty { tag("未翻訳 · 原文を表示"); source }
                    else {
                        if mode == .bullets { tag("未整理 · 訳文を表示") }
                        bodyText(p.translation)
                    }
                }
                if mode == .bullets && !p.outline.isEmpty, let original = p.sourceOutline, !original.isEmpty {
                    DisclosureGroup("原文の箇条書き") { bodyText(original) }
                }
                if p.endPage > p.page { tag(p.pageLabel) }
            }.frame(maxWidth:.infinity,alignment:.leading).textSelection(.enabled)
        }
    }
    private func tag(_ title:String) -> some View {
        Text(title).font(.caption.weight(.medium)).foregroundStyle(.secondary)
    }
    private var source: some View {
        Text(p.original).font(.system(size:p.isReference ? size*0.85 : size,design:.serif)).lineSpacing(6)
    }
    private func bodyText(_ text:String) -> some View {
        Text(Paper.styled(text)).font(.system(size:size)).lineSpacing(7)
    }
}

struct PaperIndex: View {
    @ObservedObject var reading: Reading
    @State private var mode = 0
    var body: some View {
        NavigationStack {
            List {
                Picker("一覧",selection:$mode) {
                    Text("目次").tag(0); Text("図表").tag(1); Text("しおり").tag(2)
                }.pickerStyle(.segmented).listRowBackground(Color.clear).listRowInsets(EdgeInsets())
                if mode == 0 {
                    Section("ページ") {
                        LazyVGrid(columns:[GridItem(.adaptive(minimum:48))],spacing:6) {
                            ForEach(1...reading.paper.count,id:\.self) { n in
                                Button("\(n)") { go(n) }.font(.callout.monospacedDigit())
                                    .frame(maxWidth:.infinity,minHeight:42)
                                    .background(Color.ink.opacity(n == reading.paper.page ? 0.22 : 0.05),in:RoundedRectangle(cornerRadius:8))
                                    .buttonStyle(.plain)
                            }
                        }
                    }
                    ForEach(reading.paper.passages.filter(\.isHeading)) { p in
                        Button { go(p.page) } label: { HStack { Text(p.original); Spacer(); Text("p. \(p.page)") } }
                    }
                } else if mode == 1 {
                    if reading.paper.figures.isEmpty { Text("図注が見つかりません。原本PDFで確認できます。").foregroundStyle(.secondary) }
                    ForEach(reading.paper.figures) { item in
                        Button { go(item.page,pdf:true) } label: {
                            HStack {
                                if let p = reading.document?.page(at:item.page-1) {
                                    Image(uiImage:p.thumbnail(of:CGSize(width:105,height:135),for:.cropBox))
                                        .resizable().scaledToFit().frame(width:78)
                                }
                                VStack(alignment:.leading,spacing:6) {
                                    Text("\(item.title)  ·  p. \(item.page)").bold()
                                    Text(item.caption).font(.footnote).foregroundStyle(.secondary).lineLimit(4)
                                }
                            }
                        }
                    }
                } else {
                    if reading.paper.bookmarks.isEmpty { Text("しおりはまだありません。").foregroundStyle(.secondary) }
                    ForEach(reading.paper.bookmarks.sorted(),id:\.self) { n in
                        Button("p. \(n)") { go(n) }
                    }
                    let marked = Set(reading.paper.extras?.bookmarkRows ?? [])
                    let links = reading.paper.passages.filter { p in
                        !p.isHeading && marked.contains(p.sourceID ?? -1) && reading.paper.bookmarks.contains(p.page)
                    }
                    if !links.isEmpty {
                        Section("PCで保存した段落") {
                            ForEach(links) { p in
                                Button { reading.reveal(p) } label:{
                                    Text("p. \(p.page)　\(p.translation.isEmpty ? p.original : p.translation)").lineLimit(3)
                                }
                            }
                        }
                    }
                }
            }.navigationTitle("論文を移動").navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("閉じる") { reading.panel = nil } }
        }
    }
    private func go(_ page:Int,pdf:Bool = false) {
        reading.jump(page,showPDF:pdf)
        reading.panel = nil
    }
}

private struct PaperPDF: UIViewRepresentable {
    let document: PDFDocument
    let page: Int
    let changed: (Int) -> Void
    final class Coordinator: NSObject {
        var page = 0
        let changed: (Int) -> Void
        init(changed:@escaping (Int) -> Void) { self.changed = changed }
        @objc func moved(_ note:Notification) {
            guard let view = note.object as? PDFView, let doc = view.document, let current = view.currentPage else { return }
            let n = doc.index(for:current)
            guard n < doc.pageCount, n+1 != page else { return }
            page = n+1
            DispatchQueue.main.async { [weak self] in
                if self?.page == n+1 { self?.changed(n+1) }
            }
        }
    }
    func makeCoordinator() -> Coordinator { Coordinator(changed:changed) }
    func makeUIView(context:Context) -> PDFView {
        let view = PDFView()
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.document = document
        view.autoScales = true
        NotificationCenter.default.addObserver(context.coordinator, selector:#selector(Coordinator.moved(_:)),
                                               name:.PDFViewPageChanged,object:view)
        return view
    }
    func updateUIView(_ view:PDFView,context:Context) {
        guard context.coordinator.page != page, let target = document.page(at:page-1) else { return }
        context.coordinator.page = page
        view.go(to:target)
    }
    static func dismantleUIView(_ view: PDFView, coordinator: Coordinator) {
        NotificationCenter.default.removeObserver(coordinator)
    }
}

extension Paper {
    var readableText: String {
        ([title] + passages.compactMap { p in
            if p.isHeading || p.isReference { return p.original }
            return p.translation.isEmpty ? nil : p.translation
        }).joined(separator:"\n\n")
    }
    static func styled(_ text: String) -> AttributedString {
        var result = AttributedString()
        for (n,line) in text.components(separatedBy:"\n").enumerated() {
            if n > 0 { result.append(AttributedString("\n")) }
            var segment = (try? AttributedString(markdown:line,options:.init(interpretedSyntax:.inlineOnlyPreservingWhitespace))) ?? AttributedString(line)
            segment.link = nil
            result.append(segment)
        }
        return result
    }
}
