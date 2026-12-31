import SwiftUI
import UniformTypeIdentifiers

extension Color {
    static let ink = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(red:0.53, green:0.90, blue:0.81, alpha:1)
                                          : UIColor(red:0.04, green:0.39, blue:0.34, alpha:1)
    })
    static let sheet = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(red:0.064, green:0.096, blue:0.112, alpha:1)
                                          : UIColor(red:0.973, green:0.972, blue:0.95, alpha:1)
    })
}

struct BookMark: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        let w = r.width, h = r.height
        p.move(to: .init(x:0, y:0.12*h))
        p.addQuadCurve(to:.init(x:0.45*w,y:0.33*h),control:.init(x:0.25*w,y:0.13*h))
        p.addLine(to:.init(x:0.45*w,y:0.94*h))
        p.addQuadCurve(to:.init(x:0,y:0.74*h),control:.init(x:0.22*w,y:0.76*h))
        p.closeSubpath()
        for i in 0..<3 {
            let y = CGFloat(i)*0.24*h
            p.move(to:.init(x:0.55*w,y:0.30*h+y))
            p.addQuadCurve(to:.init(x:w,y:0.09*h+y),control:.init(x:0.77*w,y:0.11*h+y))
            p.addLine(to:.init(x:w,y:0.25*h+y))
            p.addQuadCurve(to:.init(x:0.55*w,y:0.46*h+y),control:.init(x:0.74*w,y:0.27*h+y))
            p.closeSubpath()
        }
        return p
    }
}

@main
struct FolioApp: App {
    @StateObject private var shelf = Shelf()
    @StateObject private var cloud = CloudSession()
    var body: some Scene {
        WindowGroup {
            LibraryScreen()
                .tint(.ink).environmentObject(shelf).environmentObject(cloud)
                .onOpenURL { url in
                    if url.isFileURL && ["pdf","folio"].contains(url.pathExtension.lowercased()) {
                        shelf.importPDF(url)
                    }
                }
        }
    }
}

struct LibraryScreen: View {
    @EnvironmentObject private var shelf: Shelf
    @State private var importing = false
    @State private var settings = false
    @State private var removing: LibraryItem?
    @State private var search = ""
    @State private var loaded = false
    var filtered: [LibraryItem] {
        shelf.items.filter { search.isEmpty || $0.title.localizedCaseInsensitiveContains(search) }
    }
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    HStack(spacing:10) {
                        BookMark().fill(Color.ink).frame(width:34,height:34)
                        Text("Folio").font(.system(size:37,weight:.bold,design:.serif))
                        Spacer()
                        Button { settings = true } label: {
                            Image(systemName:"gearshape").font(.title3).frame(width:44,height:44)
                                .background(Color.ink.opacity(0.08),in:Circle())
                        }.accessibilityLabel("設定")
                    }
                    if shelf.items.isEmpty {
                        VStack(alignment: .leading, spacing: 18) {
                            Text("PAPER   /   READER").font(.caption.weight(.bold)).tracking(2)
                                .foregroundStyle(Color(red:0.61,green:0.92,blue:0.82))
                            Text("論文を、手のひらで。").font(.title2.bold()).minimumScaleFactor(0.8)
                            Text("原文と訳文を読み比べ、\n気になるところを先生に質問。")
                                .font(.subheadline).lineSpacing(4).foregroundStyle(.white.opacity(0.85))
                            StarChart().frame(height:100).accessibilityHidden(true)
                            addButton
                        }.padding(22).foregroundStyle(.white)
                            .background(LinearGradient(colors:[Color(red:0.034,green:0.19,blue:0.21),Color(red:0.065,green:0.31,blue:0.30)],
                                                       startPoint:.topLeading,endPoint:.bottomTrailing),in:RoundedRectangle(cornerRadius:26))
                        Text("まずはサンプルで").font(.headline)
                        Button { shelf.sample() } label: {
                            HStack(spacing:14) {
                                ZStack {
                                    RoundedRectangle(cornerRadius:8).fill(Color.ink.opacity(0.11))
                                    Image(systemName:"moon.stars").font(.title2).foregroundStyle(Color.ink)
                                }.frame(width:48,height:62)
                                VStack(alignment:.leading,spacing:6) {
                                    Text("Reading the night sky").font(.system(.headline,design:.serif))
                                    Text("架空の観測例  ·  2ページ  ·  翻訳済み").font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Image(systemName:"chevron.right").font(.footnote)
                            }.card()
                        }.buttonStyle(.plain).accessibilityIdentifier("sample")
                        Text("サンプルとPDFの閲覧には通信は不要です。")
                            .font(.footnote).foregroundStyle(.secondary)
                    } else {
                        addButton
                        HStack {
                            Text("ライブラリ").font(.title2.bold())
                            Spacer()
                            Text("\(shelf.items.count) 本").font(.subheadline).foregroundStyle(.secondary)
                        }
                        if shelf.items.count > 3 {
                            TextField("タイトルで検索",text:$search).textFieldStyle(.roundedBorder)
                        }
                        if filtered.isEmpty { Text("一致する論文はありません。").foregroundStyle(.secondary) }
                        ForEach(filtered) { item in row(item) }
                        if !shelf.items.contains(where: \.sample) {
                            Button("サンプルを開く") { shelf.sample() }.font(.callout)
                        }
                    }
                }.padding(.horizontal,20).padding(.vertical,14)
            }
            .background(Color.sheet.ignoresSafeArea())
            .toolbar(.hidden, for: .navigationBar)
            .disabled(shelf.working)
            .overlay { if shelf.working { ProgressView("読み込み中…").padding(26).background(.regularMaterial,in:RoundedRectangle(cornerRadius:20)) } }
            .sheet(isPresented:$settings) { SettingsScreen() }
            .fullScreenCover(item:$shelf.selected,onDismiss:{ shelf.refresh() }) { paper in
                ReaderScreen(paper:paper).tint(.ink)
            }
            .fileImporter(isPresented:$importing,allowedContentTypes:[.pdf,.folioPaper]) { result in
                switch result {
                case .success(let url): shelf.importPDF(url)
                case .failure(let error): shelf.error = error.localizedDescription
                }
            }
            .alert("読み込みを確認",isPresented:Binding(get:{shelf.error != nil},set:{if !$0 {shelf.error = nil}})) {
                Button("閉じる",role:.cancel) {}
            } message:{ Text(shelf.error ?? "") }
            .confirmationDialog("論文、訳文、質問履歴を端末から削除しますか？",
                isPresented:Binding(get:{removing != nil},set:{if !$0 {removing = nil}}),
                titleVisibility:.visible,presenting:removing) { item in
                    Button("削除",role:.destructive) { shelf.delete(item.id) }
                    Button("キャンセル",role:.cancel) {}
                }
            .task {
                guard !loaded else { return }
                loaded = true
                shelf.refresh()
                #if DEBUG
                let flags = ProcessInfo.processInfo.arguments
                if flags.contains("-folio-sample") { shelf.sample() }
                #if targetEnvironment(simulator)
                if flags.contains("-folio-import-check") { shelf.importCheck() }
                if flags.contains("-folio-reopen-check") { shelf.reopenCheck() }
                #endif
                #endif
            }
        }
    }
    private var addButton: some View {
        Button { importing = true } label: {
            Label("PDF・Folioを読み込む",systemImage:"plus").font(.headline).frame(maxWidth:.infinity,minHeight:52)
                .foregroundStyle(Color(red:0.03,green:0.23,blue:0.23))
                .background(Color(red:0.61,green:0.91,blue:0.82),in:RoundedRectangle(cornerRadius:15))
        }.buttonStyle(.plain)
    }
    private func row(_ item: LibraryItem) -> some View {
        HStack(alignment:.top,spacing:8) {
            Button { shelf.open(item.id) } label: {
                VStack(alignment:.leading,spacing:12) {
                    HStack(spacing:8) {
                        Label(item.sample ? "サンプル" : "論文",systemImage:"doc.text")
                        Text("\(item.count)ページ")
                        if item.stars > 0 { Label("\(item.stars)",systemImage:"bookmark.fill") }
                    }.font(.caption.weight(.medium)).foregroundStyle(Color.ink)
                    Text(item.title).font(.system(.title3,design:.serif,weight:.semibold)).lineLimit(3)
                        .multilineTextAlignment(.leading)
                    ProgressView(value:Double(item.page),total:Double(item.count)).tint(.ink)
                    HStack {
                        Text("p. \(item.page) から読む")
                        Spacer()
                        Text("翻訳 \(item.translated) / \(item.total)")
                    }.font(.caption).foregroundStyle(.secondary)
                }.contentShape(Rectangle())
            }.buttonStyle(.plain)
            Menu {
                Button("削除",systemImage:"trash",role:.destructive) { removing = item }
            } label:{ Image(systemName:"ellipsis").frame(width:36,height:38) }.accessibilityLabel("論文の操作")
        }.card()
    }
}

private struct StarChart: View {
    var body: some View {
        Canvas { context, size in
            let points = [(0.02,0.70),(0.19,0.30),(0.34,0.51),(0.53,0.10),(0.68,0.54),(0.88,0.39),(0.98,0.68)]
            var path = Path()
            for (i,xy) in points.enumerated() {
                let point = CGPoint(x:xy.0*size.width,y:xy.1*size.height)
                if i == 0 { path.move(to:point) } else { path.addLine(to:point) }
                let star = Path(ellipseIn:CGRect(x:point.x-3,y:point.y-3,width:6,height:6))
                context.fill(star,with:.color(.white))
                context.stroke(Path(ellipseIn:star.boundingRect.insetBy(dx:-6,dy:-6)),with:.color(.white.opacity(0.28)))
            }
            context.stroke(path,with:.color(.white.opacity(0.45)),style:StrokeStyle(lineWidth:1,dash:[4,4]))
        }
    }
}
extension View {
    func card() -> some View {
        padding(16).frame(maxWidth:.infinity,alignment:.leading)
            .background(Color(uiColor:.secondarySystemGroupedBackground),in:RoundedRectangle(cornerRadius:18))
            .overlay(RoundedRectangle(cornerRadius:18).stroke(Color.primary.opacity(0.065)))
    }
}
