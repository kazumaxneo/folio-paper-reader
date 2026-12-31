import SwiftUI
import PDFKit
import ImageIO

extension Reading {
    func cite(_ page: Int) {
        jump(page,showPDF:true)
        panel = nil
    }
    func showFigure(_ base: String) {
        focusFigure = base
        panel = .visuals
    }
    var plates: [Visual] {
        if let list = paper.extras?.visuals, !list.isEmpty { return list }
        // Standalone PDF. Never guess the bounds of a panel from a caption alone.
        return paper.figures.map { f in
            let caption = paper.passages.first { $0.page == f.page && $0.original.contains(f.title) }?.translation ?? ""
            let p = Visual.Panel(label:"全体",original:f.caption,translation:caption)
            let table = f.title.lowercased().contains("table") || f.title.contains("表")
            return Visual(title:f.title,kind:table ? "table" : "figure",base:f.id,style:"PDF",page:f.page,asset:0,panels:[p])
        }
    }
    // Only use coordinates of actual standalone marker glyphs on an unrotated
    // page. Tables, ambiguous markers, and multi-figure pages stay intact.
    func detectedPanels(_ item: Visual) -> [Visual.Panel] {
        guard item.kind == "figure", item.style == "PDF", item.asset == 0,
              paper.figures.filter({$0.page == item.page}).count == 1,
              let page = document?.page(at:item.page-1), page.rotation == 0,
              let text = page.string, let base = item.panels.first,
              let rule = try? NSRegularExpression(pattern:#"(?m)^[ \t]*\(?([a-zA-Z])[.)]?[ \t]*$"#) else { return item.panels }
        let frame = page.bounds(for:.cropBox)
        guard frame.width > 0 && frame.height > 0 else { return item.panels }
        let matches = rule.matches(in:text,range:NSRange(text.startIndex...,in:text))
        guard (2...40).contains(matches.count) else { return item.panels }
        var spots = [(String,CGRect)]()
        for c in "abcdefghijklmnopqrstuvwxyz" {
            let found = matches.filter { (text as NSString).substring(with:$0.range(at:1)).lowercased() == String(c) }
            guard found.count == 1, let selection = page.selection(for:found[0].range(at:1)) else { break }
            let b = selection.bounds(for:page)
            guard frame.contains(b), b.height > 3 else { break }
            spots.append((selection.string ?? String(c),CGRect(x:b.minX-frame.minX,y:frame.maxY-b.maxY,width:b.width,height:b.height)))
        }
        guard spots.count >= 2, let first = spots.first?.1, first.minX < frame.width*0.45 else { return item.panels }
        var panels = [base]
        for (label,b) in spots {
            guard (0.7...1.4).contains(b.height/first.height) else { return item.panels }
            let others = spots.map(\.1)
            let x = max(0,b.minX-4), y = max(0,b.minY-4)
            var right = frame.width, end = frame.height
            for point in others where abs(point.minY - b.minY) < 1.6*b.height && point.minX > b.maxX {
                right = min(right,point.minX)
            }
            for point in others where point.minY > b.maxY && point.minX < right {
                end = min(end,point.minY)
            }
            guard right-x > frame.width*0.11, end-y > frame.height*0.07 else { return item.panels }
            let rect = [x/frame.width,y/frame.height,(right-x)/frame.width,(end-y)/frame.height].map { Double($0) }
            panels.append(.init(label:label,original:base.original,translation:base.translation,rect:rect))
        }
        return panels
    }
}

struct VisualReader: View {
    @ObservedObject var reading: Reading
    @State private var items = [Visual]()
    @State private var index = 0
    @State private var panel = 0
    @State private var image: UIImage?
    @State private var zoom = false
    private var current: Visual? { items.indices.contains(index) ? items[index] : nil }
    private var bases: [String] {
        var seen = Set<String>()
        return items.map(\.base).filter { seen.insert($0).inserted }
    }
    var body: some View {
        NavigationStack {
            Group {
                if let item = current {
                    GeometryReader { box in
                        let wide = box.size.width > box.size.height
                        let layout = wide ? AnyLayout(HStackLayout(spacing:16)) : AnyLayout(VStackLayout(spacing:12))
                        layout {
                            picture(item)
                                .frame(width:wide ? box.size.width*0.53 : nil,height:wide ? nil : box.size.height*0.49)
                            detail(item).id("\(index)/\(panel)")
                        }.frame(maxWidth:.infinity,maxHeight:.infinity)
                        .contentShape(Rectangle())
                        .simultaneousGesture(DragGesture(minimumDistance:34).onEnded { g in
                            let d = g.translation
                            if abs(d.width) > 58 && abs(d.width) > abs(d.height)*1.8 {
                                move(d.width < 0 ? 1 : -1)
                            }
                        })
                    }.padding(.horizontal,16).padding(.bottom,12)
                } else {
                    ContentUnavailableView("図が見つかりません",systemImage:"photo",description:Text("原本PDFで確認するか、PCで書き出した .folio を読み込んでください。"))
                    Button("原本を開く") { reading.cite(reading.paper.page) }
                }
            }.background(Color.sheet.ignoresSafeArea())
                .navigationTitle("図を読む").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement:.cancellationAction) { Button("閉じる") { reading.panel = nil } }
                    ToolbarItem(placement:.primaryAction) {
                        Menu {
                            ForEach(items.indices,id:\.self) { n in
                                Button("\(items[n].title)  ·  \(items[n].style)") { show(n) }
                            }
                        } label:{ Image(systemName:"square.grid.2x2").accessibilityLabel("図・表・要約の一覧") }
                    }
                }
        }.onAppear {
            items = reading.plates
            let target = items.firstIndex { $0.base == reading.focusFigure } ?? items.firstIndex { $0.page == reading.paper.page } ?? 0
            reading.focusFigure = nil
            show(target)
        }.fullScreenCover(isPresented:$zoom) {
            ZStack(alignment:.topTrailing) {
                Color.black.ignoresSafeArea()
                if let image { MagnifiedImage(image:image) }
                Button { zoom = false } label: {
                    Image(systemName:"xmark.circle.fill").font(.largeTitle).symbolRenderingMode(.palette)
                        .foregroundStyle(.white,.black.opacity(0.65)).padding()
                }.accessibilityLabel("閉じる")
            }
        }
    }
    private func show(_ n: Int, _ part: Int = 0) {
        guard items.indices.contains(n), items[n].panels.indices.contains(part) else { return }
        if items[n].panels.count == 1 && items[n].style == "PDF" {
            let old = items[n]
            items[n] = Visual(title:old.title,kind:old.kind,base:old.base,style:old.style,page:old.page,asset:old.asset,panels:reading.detectedPanels(old))
        }
        index = n
        panel = part
        let item = items[n]
        var raw: UIImage?
        if item.asset == 0 {
            raw = reading.document?.page(at:item.page-1)?.thumbnail(of:CGSize(width:2100,height:2800),for:.cropBox)
        } else if let file = CGImageSourceCreateWithURL(Documents.image(reading.paper.id,item.asset) as CFURL,nil) {
            let options: [CFString:Any] = [kCGImageSourceThumbnailMaxPixelSize:3200,kCGImageSourceCreateThumbnailFromImageAlways:true]
            let settings = options as CFDictionary
            if let cg = CGImageSourceCreateThumbnailAtIndex(file,0,settings) { raw = UIImage(cgImage:cg) }
        }
        if let r = item.panels[part].rect, r.count == 4, let cg = raw?.cgImage {
            let w = Double(cg.width), h = Double(cg.height)
            let region = CGRect(x:r[0]*w,y:r[1]*h,width:r[2]*w,height:r[3]*h).integral
            if let cut = cg.cropping(to:region) { raw = UIImage(cgImage:cut) }
        }
        image = raw
    }
    private func move(_ delta: Int) {
        guard let item = current, let pos = bases.firstIndex(of:item.base), bases.indices.contains(pos+delta) else { return }
        let next = bases[pos+delta]
        show(items.firstIndex { $0.base == next && $0.style == item.style } ?? items.firstIndex { $0.base == next } ?? index)
    }
    private func picture(_ item: Visual) -> some View {
        VStack(spacing:6) {
            HStack {
                Button { move(-1) } label:{Image(systemName:"chevron.left").frame(width:40,height:40)}
                    .disabled(item.base == bases.first).accessibilityLabel("前の図")
                Spacer()
                Text(item.title).font(.headline).lineLimit(1)
                Button("p. \(item.page)") { reading.cite(item.page) }.font(.subheadline)
                Spacer()
                Button { move(1) } label:{Image(systemName:"chevron.right").frame(width:40,height:40)}
                    .disabled(item.base == bases.last).accessibilityLabel("次の図")
            }
            if let image {
                Button { zoom = true } label:{
                    Image(uiImage:image).resizable().scaledToFit().frame(maxWidth:.infinity,maxHeight:.infinity)
                        .background(Color.white,in:RoundedRectangle(cornerRadius:12))
                        .overlay(alignment:.bottomTrailing) {
                            Image(systemName:"arrow.up.left.and.arrow.down.right").padding(9).background(.regularMaterial,in:Circle()).padding(6)
                        }
                }.buttonStyle(.plain).accessibilityLabel("拡大")
            } else {
                Button("PDFで確認") { reading.cite(item.page) }.frame(maxWidth:.infinity,maxHeight:.infinity)
            }
            if item.panels.count > 1 {
                ScrollView(.horizontal,showsIndicators:false) {
                    HStack(spacing:6) {
                        ForEach(item.panels.indices,id:\.self) { n in
                            Button { show(index,n) } label:{
                                Text(item.panels[n].label).font(.subheadline.bold()).frame(minWidth:44,minHeight:42)
                                    .foregroundStyle(panel == n ? Color.sheet : Color.ink)
                                    .background(Color.ink.opacity(panel == n ? 1 : 0.08),in:Capsule())
                            }
                        }
                    }
                }.fixedSize(horizontal:false,vertical:true)
            }
        }
    }
    private func detail(_ item: Visual) -> some View {
        let part = item.panels[panel]
        return ScrollView {
            VStack(alignment:.leading,spacing:14) {
                Menu {
                    ForEach(items.indices.filter{ items[$0].base == item.base },id:\.self) { n in
                        Button(items[n].style) { show(n) }
                    }
                } label:{ Label(item.style,systemImage:"square.stack").font(.subheadline.bold()) }
                Text(item.kind == "table" ? (panel == 0 ? "表の読み方" : part.label) : (panel == 0 ? "図の読み方" : "パネル \(part.label)")).font(.title2.bold())
                if panel > 0 && part.rect == nil { Text("位置を特定できないため全体を表示しています。").font(.footnote).foregroundStyle(.secondary) }
                if panel > 0 && item.style == "PDF" { Text("PDFの記号から推定した範囲です。図注は全体のものです。").font(.footnote).foregroundStyle(.secondary) }
                if !part.translation.isEmpty {
                    Text(part.translation).lineSpacing(6)
                    if !part.original.isEmpty && part.original != part.translation {
                        DisclosureGroup("原文を確認") { Text(part.original).font(.callout).lineSpacing(4) }
                    }
                } else {
                    if !part.original.isEmpty { Text(part.original).lineSpacing(5) }
                    if part.original.range(of:"[ぁ-ヿ一-龯]",options:.regularExpression) == nil {
                        Text("日本語の解説は未保存です。").font(.footnote).foregroundStyle(.secondary)
                    }
                }
                if let pins = item.pins {
                    ForEach(pins.indices,id:\.self) { i in Text("\(i+1)  \(pins[i].text)").font(.callout) }
                }
                Button("原本で確認  ·  p. \(item.page)") { reading.cite(item.page) }.buttonStyle(.bordered)
            }.frame(maxWidth:.infinity,alignment:.leading).textSelection(.enabled).padding(.vertical,6)
        }
    }
}

private struct MagnifiedImage: UIViewRepresentable {
    let image: UIImage
    final class Coordinator: NSObject, UIScrollViewDelegate {
        let view = UIImageView()
        func viewForZooming(in scrollView: UIScrollView) -> UIView? { view }
    }
    func makeCoordinator() -> Coordinator { Coordinator() }
    func makeUIView(context: Context) -> UIScrollView {
        let ui = UIScrollView()
        ui.delegate = context.coordinator
        ui.maximumZoomScale = 7
        context.coordinator.view.image = image
        context.coordinator.view.contentMode = .scaleAspectFit
        ui.addSubview(context.coordinator.view)
        return ui
    }
    func updateUIView(_ ui: UIScrollView,context: Context) {}
    func sizeThatFits(_ proposal: ProposedViewSize,uiView: UIScrollView,context: Context) -> CGSize? {
        let size = proposal.replacingUnspecifiedDimensions()
        uiView.zoomScale = 1
        context.coordinator.view.frame = CGRect(origin:.zero,size:size)
        uiView.contentSize = size
        return size
    }
}

struct EvidenceView: View {
    @ObservedObject var reading: Reading
    @State private var cards = [Evidence]()
    var body: some View {
        NavigationStack {
            List {
                Section { Text("抜粋は確認の出発点です。著者の記述と解釈を分けて検討しましょう。").font(.callout) }
                if cards.isEmpty { Text("本文のある論文で利用できます。") }
                ForEach(cards.indices,id:\.self) { i in
                    Section {
                        VStack(alignment:.leading,spacing:12) {
                            Text(cards[i].question).font(.headline)
                            Text((cards[i].translated == true ? "訳文" : "原文") + (cards[i].weak == true ? "  ·  関連候補" : "  ·  抜粋"))
                                .font(.caption).foregroundStyle(.secondary)
                            Text(cards[i].quote).font(.callout).lineSpacing(5).textSelection(.enabled)
                                .padding(.leading,12).overlay(alignment:.leading){ Rectangle().fill(Color.ink.opacity(0.4)).frame(width:3) }
                            HStack {
                                Button("p. \(cards[i].page) ↗") { reading.cite(cards[i].page) }
                                if let p = reading.paper.passages.first(where:{ !$0.isHeading && ($0.sourceID ?? $0.id) == cards[i].sourceID &&
                                    ($0.original.contains(cards[i].quote) || $0.translation.contains(cards[i].quote)) }) {
                                    Button("本文") { reading.reveal(p) }
                                }
                                ForEach(reading.plates.filter { cards[i].figures.contains($0.base) && ($0.kind == "figure" || $0.kind == "table") }.prefix(3),id:\.base) { f in
                                    Button(f.title) { reading.showFigure(f.base) }
                                }
                            }.buttonStyle(.bordered)
                            if !cards[i].analysis.isEmpty {
                                Text("AIの見解").font(.caption.bold()).foregroundStyle(.secondary)
                                Text(cards[i].analysis).lineSpacing(5).textSelection(.enabled)
                            }
                            TextField("自分のメモ",text:Binding(get:{cards[i].note ?? ""},set:{ cards[i].note = $0 }),axis:.vertical)
                                .textFieldStyle(.roundedBorder)
                                .onChange(of:cards[i].note) { persist() }
                            Button("この観点をAIに質問") { reading.facet = i; reading.panel = .evaluate }
                                .buttonStyle(.borderless).disabled(reading.running)
                        }.padding(.vertical,5)
                    } header: { Text(String(format:"%02d   ",i+1)+cards[i].title).font(.subheadline.bold()).foregroundStyle(Color.ink) }
                }
            }.navigationTitle("批判的に読む").navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("閉じる") { reading.panel = nil } }
                .onAppear { cards = reading.paper.evidence }
        }
    }
    private func persist() {
        var data = reading.paper.extras ?? StudyData()
        data.review = cards
        reading.paper.extras = data
        reading.save()
    }
}

struct StudyNotes: View {
    @ObservedObject var reading: Reading
    @State private var newText = ""
    var body: some View {
        NavigationStack {
            List {
                Section("p. \(reading.paper.page)") {
                    TextField("自分のメモ",text:$newText,axis:.vertical)
                    Button("保存") {
                        var data = reading.paper.extras ?? StudyData()
                        data.notes.append(.init(page:reading.paper.page,selection:"",question:"",text:newText))
                        reading.paper.extras = data
                        reading.save()
                        newText = ""
                    }.disabled(newText.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
                }
                let notes = reading.paper.extras?.notes ?? []
                Section("保存したメモ") {
                    ForEach(notes.indices.reversed(),id:\.self) { i in
                        VStack(alignment:.leading,spacing:8) {
                            if !notes[i].question.isEmpty { Text(notes[i].question).bold() }
                            if !notes[i].selection.isEmpty { Text(notes[i].selection).foregroundStyle(.secondary).font(.callout) }
                            Text(notes[i].text).textSelection(.enabled)
                            Button("p. \(notes[i].page) ↗") { reading.cite(notes[i].page) }.buttonStyle(.borderless)
                        }
                    }
                }
                Section("質問履歴") {
                    ForEach(reading.paper.answers.reversed()) { a in
                        VStack(alignment:.leading,spacing:8) {
                            Text(a.question).bold()
                            Text(a.text).textSelection(.enabled)
                            Button("p. \(a.page) ↗") { reading.cite(a.page) }.buttonStyle(.borderless)
                        }
                    }
                }
            }.navigationTitle("メモと質問").navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("閉じる") { reading.panel = nil } }
        }
    }
}
