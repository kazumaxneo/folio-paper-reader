import SwiftUI

struct ActionScreen: View {
    @EnvironmentObject private var cloud: CloudSession
    @ObservedObject var reading: Reading
    let asking: Bool
    var reviewing = false
    @AppStorage("runLimit") private var limit = 250_000
    @State private var kind: OperationKind = .translate
    @State private var onlyPage = true
    @State private var chosen = Set<String>()
    @State private var question = ""
    @State private var brief = false
    @State private var confirmed = false
    @State private var settings = false
    @State private var preview = false
    @FocusState private var editing: Bool

    private var plan: TaskGroupPlan {
        if reviewing { return reading.paper.reviewPlan(reading.facet) }
        let current = onlyPage || asking
        let sections = current ? Set(reading.paper.chapters).subtracting(PaperParser.optionalSections) : chosen
        return TaskGroupPlan.make(asking ? .question : kind,for:reading.paper,
                                  sections:sections,onlyPage:current,brief:brief,question:question)
    }
    private var validQuestion: Bool {
        reviewing || !asking || (question.utf8.count <= 1200 && !question.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
    }
    var body: some View {
        let p = plan
        NavigationStack {
            Form {
                if reviewing {
                    Section("この観点だけを検討") { Text(p.calls.first?.question ?? "対象なし") }
                } else if asking { conversation } else { options }
                if validQuestion && p.calls.isEmpty {
                    Text(asking ? "このページには送れる本文がありません。" :
                         kind == .translate ? "範囲内に未翻訳の本文がありません。" :
                         "範囲内に未整理の訳文がありません。先に翻訳してください。")
                        .font(.callout).foregroundStyle(.secondary)
                }
                Section {
                    Button { settings = true } label: {
                        HStack {
                            Label(cloud.ready ? "GPT-5.4 mini" : "クラウド設定",systemImage:cloud.ready ? "checkmark.icloud" : "gearshape")
                                .font(.headline)
                            Spacer()
                            Image(systemName:"chevron.right").font(.caption)
                        }
                    }
                    if !cloud.ready { Text(cloud.state).font(.footnote).foregroundStyle(.secondary) }
                    if !p.calls.isEmpty && validQuestion {
                        LabeledContent("送信予定",value:"\(p.calls.count) 回 · \(p.bytes) B")
                        LabeledContent("最大費用の目安",value:TaskGroupPlan.dollars(p.reserve))
                        LabeledContent("1回の操作上限",value:TaskGroupPlan.dollars(limit))
                        if cloud.ready {
                            LabeledContent("サーバーの本日残り枠",value:TaskGroupPlan.dollars(cloud.remaining))
                        }
                        Button("送るテキストを確認") { preview = true }
                        if p.reserve > limit || (cloud.ready && p.reserve > cloud.remaining) {
                            Text("上限を超えています。範囲を絞ってください。").foregroundStyle(.orange)
                        }
                        Link("付与クレジットを確認",destination:URL(string:"https://platform.openai.com/settings/organization/billing/credit-grants")!)
                        Toggle("有効な付与残高の範囲内です",isOn:$confirmed).font(.subheadline)
                    }
                } header: { Text("クラウド処理") } footer: {
                    Text("実行時に選択した本文と入力内容を専用サーバーからOpenAIに送ります。PDFファイルは送信しません。")
                }
                Button { reading.run(p,using:cloud,limit:limit) } label: {
                    Text(asking ? "質問を送る" : "\(kind.title)を開始").font(.headline)
                        .frame(maxWidth:.infinity,minHeight:42)
                }.buttonStyle(.borderedProminent).tint(.ink).foregroundStyle(Color.sheet)
                    .listRowBackground(Color.clear).listRowInsets(EdgeInsets())
                    .disabled(!cloud.ready || !confirmed || !validQuestion || p.calls.isEmpty || p.reserve > limit || p.reserve > cloud.remaining || reading.running)
            }
            .navigationTitle(asking ? "先生に質問" : "翻訳・箇条書き").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.cancellationAction) { Button("閉じる") { reading.panel = nil } }
                ToolbarItemGroup(placement:.keyboard) { Spacer(); Button("完了") { editing = false } }
            }
            .onAppear {
                if chosen.isEmpty { chosen = Set(reading.paper.chapters).subtracting(PaperParser.optionalSections) }
                if reading.mode == .bullets { kind = .outline }
            }
            .onChange(of:p.calls) { confirmed = false }
            .sheet(isPresented:$settings,onDismiss:{confirmed = false}) { SettingsScreen() }
            .sheet(isPresented:$preview) {
                NavigationStack {
                    List(Array(p.calls.enumerated()),id:\.offset) { n, call in
                        Section("送信 \(n+1)") {
                            if !call.question.isEmpty { Text(call.question).bold() }
                            Text(call.text).textSelection(.enabled)
                        }
                    }.navigationTitle("送信内容").navigationBarTitleDisplayMode(.inline)
                        .toolbar { Button("閉じる") { preview = false } }
                }
            }
        }
    }
    private var options: some View {
        Group {
            Section {
                Picker("処理",selection:$kind) {
                    Text("日本語訳").tag(OperationKind.translate)
                    Text("訳文を箇条書き").tag(OperationKind.outline)
                }.pickerStyle(.segmented)
                if kind == .outline {
                    Toggle("結果を保って少し短く",isOn:$brief)
                }
            }
            Section {
                Picker("範囲",selection:$onlyPage) {
                    Text("今のページ").tag(true)
                    Text("章を選ぶ").tag(false)
                }.pickerStyle(.segmented)
                if onlyPage {
                    Text("p. \(reading.paper.page) を含む段落").font(.subheadline)
                } else {
                    HStack {
                        Button("主要な章") { chosen = Set(reading.paper.chapters).subtracting(PaperParser.optionalSections) }
                        Spacer()
                        Button("すべて外す") { chosen.removeAll() }
                    }.buttonStyle(.borderless)
                    ForEach(reading.paper.chapters,id:\.self) { name in
                        Toggle(name,isOn:Binding(get:{chosen.contains(name)},set:{ on in
                            if on { chosen.insert(name) } else { chosen.remove(name) }
                        }))
                    }
                }
            } header:{ Text("対象範囲") } footer:{
                Text("処理済みの段落と参考文献は除きます。謝辞などは「章を選ぶ」から追加できます。")
            }
        }
    }
    @ViewBuilder private var conversation: some View {
        if !reading.paper.answers.isEmpty {
            Section("この論文の質問履歴") {
                ForEach(reading.paper.answers.reversed()) { answer in
                    VStack(alignment:.leading,spacing:8) {
                        Text("p. \(answer.page)　\(answer.question)").font(.headline)
                        Text(Paper.styled(answer.text)).lineSpacing(5).textSelection(.enabled)
                    }.padding(.vertical,8)
                }
            }
        }
        Section {
            TextField("このページについて質問…",text:$question,axis:.vertical)
                .lineLimit(3...8).focused($editing)
            if question.utf8.count > 1200 { Text("質問をもう少し短くしてください。").foregroundStyle(.orange) }
            ForEach(["初めて学ぶ人向けに説明して","結論の根拠と限界は？","専門用語をかみ砕いて"],id:\.self) { s in
                Button(s) { question = s; editing = false }.font(.subheadline)
            }
        } header: { Text("p. \(reading.paper.page) の本文から") }
        footer: { Text("現在のページを含む主要な段落の先頭4,200文字までを使います。図の画像や過去の質問は送りません。") }
    }
}
