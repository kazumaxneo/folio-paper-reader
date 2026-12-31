import SwiftUI
import WebKit

/// Only this private, authenticated origin can receive an approved text selection.
/// No provider credential, bearer token or cookie is copied into native preferences.
@MainActor final class CloudSession: NSObject, ObservableObject, WKNavigationDelegate {
    @Published private(set) var address: String
    @Published private(set) var state = "未接続"
    @Published private(set) var ready = false
    @Published private(set) var remaining = 0
    let view = WKWebView(frame: .zero)
    private var ownerPage: URL?
    private var version = UUID()
    private let preference = "FolioPrivateService"
    override init() {
        address = UserDefaults.standard.string(forKey: "FolioPrivateService") ?? ""
        super.init()
        view.navigationDelegate = self
        view.allowsBackForwardNavigationGestures = true
    }
    func connect(_ raw: String) {
        guard let url = ServiceAddress.parse(raw) else {
            state = "専用の https://…chatgpt.site アドレスを入力してください。"
            ready = false
            return
        }
        version = UUID()
        ownerPage = url
        address = url.absoluteString
        UserDefaults.standard.set(address, forKey: preference)
        state = "接続中…"
        ready = false
        view.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 25))
    }
    func forget() {
        ready = false
        version = UUID()
        ownerPage = nil
        view.stopLoading()
        view.loadHTMLString("", baseURL: nil)
        view.configuration.websiteDataStore.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(),
                                                       modifiedSince: .distantPast) {}
        UserDefaults.standard.removeObject(forKey: preference)
        address = ""
        state = "未接続"
    }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        ready = false
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let ownerPage else { return }
        guard webView.url.flatMap({ServiceAddress.parse($0.absoluteString)}) == ownerPage else {
            state = "サインインを完了してください。"
            return
        }
        let id = version
        Task {
            do {
                let status = try await send(nil)
                guard version == id else { return }
                ready = status.ready == true
                remaining = status.remaining ?? 0
                state = ready ? "接続済み · GPT-5.4 mini" : (status.error ?? "サーバー設定が必要です。")
            } catch {
                if version == id { state = error.localizedDescription }
            }
        }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if ownerPage != nil { state = "接続できません。ネットワークとURLを確認してください。" }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ready = false
        state = "もう一度接続してください。"
    }
    private struct Reply: Decodable {
        var ready: Bool?
        var remaining: Int?
        var text: String?
        var error: String?
    }
    private func send(_ request: AIRequest?) async throws -> Reply {
        let id = version
        let login = ReadingError.invalid("設定で専用サーバーに再接続してください。")
        guard let ownerPage, let current = view.url, ServiceAddress.parse(current.absoluteString) == ownerPage else { throw login }
        let body = try request.map { String(decoding: try JSONEncoder().encode($0), as: UTF8.self) } ?? ""
        // WKWebView keeps its own login session. A redirect or a different origin must never get paper data.
        let script = """
        if (location.origin !== new URL(base).origin || location.pathname !== '/') return '';
        const control = new AbortController();
        const timer = setTimeout(() => control.abort(), 90000);
        try {
          const r = await fetch(new URL('/api/folio', base).href, {
            method: payload.length ? 'POST' : 'GET',
            mode: 'same-origin', credentials: 'same-origin', cache: 'no-store',
            redirect: 'error', signal: control.signal,
            headers: { 'Content-Type':'application/json', 'X-Folio-Client':'iphone-v1' },
            body: payload.length ? payload : undefined
          });
          return (r.headers.get('content-type') || '').includes('application/json') ? await r.text() : '';
        } finally { clearTimeout(timer); }
        """
        let response: Any?
        do {
            response = try await view.callAsyncJavaScript(script,
                arguments: ["payload":body,"base":ownerPage.absoluteString], in: nil, contentWorld: .defaultClient)
        } catch { throw ReadingError.invalid("通信が途切れました。設定で接続状況を確認してください。") }
        guard version == id, let raw = response as? String,
              let reply = try? JSONDecoder().decode(Reply.self, from: Data(raw.utf8)) else { throw login }
        if let balance = reply.remaining { remaining = balance }
        return reply
    }
    func complete(_ request: AIRequest) async throws -> String {
        guard ready else { throw ReadingError.invalid("設定で接続してください。") }
        let reply = try await send(request)
        guard let result = reply.text?.trimmingCharacters(in: .whitespacesAndNewlines), !result.isEmpty else {
            if reply.ready == false { ready = false; state = reply.error ?? "接続を確認してください。" }
            throw ReadingError.invalid(reply.error ?? "応答を読み取れませんでした。")
        }
        return result
    }
}

private struct LoginView: UIViewRepresentable {
    let view: WKWebView
    func makeUIView(context: Context) -> WKWebView { view }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

struct SettingsScreen: View {
    @EnvironmentObject var cloud: CloudSession
    @Environment(\.dismiss) private var dismiss
    @AppStorage("runLimit") private var limit = 250_000
    @AppStorage("readingSize") private var fontSize = 18.0
    @State private var url = ""
    var body: some View {
        NavigationStack {
            Form {
                Section("読書") {
                    Stepper("本文サイズ　\(Int(fontSize)) pt", value: $fontSize, in: 15...26)
                }
                Section {
                    Picker("1回の上限額", selection: $limit) {
                        ForEach([50_000,100_000,250_000,500_000,1_000_000], id: \.self) { value in
                            Text(TaskGroupPlan.dollars(value)).tag(value)
                        }
                    }
                    Link("付与クレジットを確認", destination: URL(string:"https://platform.openai.com/settings/organization/billing/credit-grants")!)
                } header: { Text("OpenAI API") } footer: {
                    Text("残高は自動取得しません。無料付与分の残額と有効期限を確認してから実行してください。")
                }
                Section {
                    TextField("https://…chatgpt.site", text: $url)
                        .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                    Button("専用サーバーに接続") { cloud.connect(url) }.disabled(url.isEmpty)
                    Label(cloud.state, systemImage: cloud.ready ? "checkmark.circle.fill" : "network").font(.footnote)
                    if !cloud.address.isEmpty {
                        LoginView(view: cloud.view).frame(minHeight: 330).listRowInsets(EdgeInsets())
                        Button("端末の接続情報を削除", role: .destructive) { cloud.forget(); url = "" }
                    }
                } header: { Text("クラウド接続") } footer: {
                    Text("ご自身のFolio専用URLを指定してください。APIキーは入力しません。論文はこの端末だけに保存されます。")
                }
            }
            .navigationTitle("設定").navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("完了") { dismiss() } }
            .onAppear {
                url = cloud.address
                if !url.isEmpty && !cloud.ready { cloud.connect(url) }
            }
        }
    }
}
