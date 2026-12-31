import SwiftUI
import AVFoundation

@MainActor final class Narrator: NSObject, ObservableObject, AVSpeechSynthesizerDelegate {
    private let speaker = AVSpeechSynthesizer()
    private var current: AVSpeechUtterance?
    @Published private(set) var lines = [SpokenLine]()
    @Published private(set) var index = 0
    @Published private(set) var playing = false
    @Published var speed = 1.0
    @Published var error: String?
    @Published var highlight: NSRange?
    override init() {
        super.init()
        speaker.delegate = self
        speaker.usesApplicationAudioSession = true
    }
    func load(_ paper: Paper, mode: AudioMode) {
        stop()
        lines = paper.script(mode)
        index = 0
    }
    func seek(_ position: Int) {
        let restart = playing
        cancel()
        index = min(max(0,position),max(0,lines.count-1))
        if restart { play() }
    }
    func toggle() {
        if playing {
            if !speaker.pauseSpeaking(at:.immediate) { cancel() }
            playing = false
        } else if current != nil && speaker.isPaused && speaker.continueSpeaking() {
            playing = true
        } else { play() }
    }
    private func play() {
        guard lines.indices.contains(index) else { return }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback,mode:.spokenAudio)
            try session.setActive(true)
            playing = true
            error = nil
            say()
        } catch { self.error = "オーディオを開始できません。"; stop() }
    }
    private func say() {
        let line = lines[index]
        let phrase = AVSpeechUtterance(string:line.text)
        phrase.voice = AVSpeechSynthesisVoice(language:line.japanese ? "ja-JP" : "en-US")
        phrase.rate = min(AVSpeechUtteranceMaximumSpeechRate,max(AVSpeechUtteranceMinimumSpeechRate,AVSpeechUtteranceDefaultSpeechRate*Float(speed)))
        current = phrase
        highlight = nil
        speaker.speak(phrase)
    }
    private func cancel() {
        current = nil
        highlight = nil
        speaker.stopSpeaking(at:.immediate)
    }
    func stop() {
        let active = playing || current != nil
        cancel()
        playing = false
        if active { try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation) }
    }
    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in
            guard self.current === utterance, self.playing else { return }
            if self.index + 1 < self.lines.count { self.index += 1; self.say() }
            else { self.stop(); self.index = 0 }
        }
    }
    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange, utterance: AVSpeechUtterance) {
        Task { @MainActor in if self.current === utterance { self.highlight = range } }
    }
}

struct ListeningView: View {
    @ObservedObject var reading: Reading
    @StateObject private var voice = Narrator()
    @State private var mode = AudioMode.all
    private var time: String {
        let seconds = Int(voice.lines.reduce(0.0){$0+$1.seconds}/voice.speed)
        return String(format:"約%d分%02d秒",seconds/60,seconds%60)
    }
    var body: some View {
        NavigationStack {
            VStack(spacing:12) {
                Picker("範囲",selection:$mode) {
                    ForEach(AudioMode.allCases,id:\.self) { Text($0.rawValue).tag($0) }
                }.pickerStyle(.segmented).padding(.horizontal)
                if let error = voice.error { Text(error).foregroundStyle(.red) }
                if voice.lines.isEmpty {
                    ContentUnavailableView("対象の段落がありません",systemImage:"text.magnifyingglass",description:Text("見出しを判別できない場合は「全文」を選んでください。"))
                } else {
                    HStack {
                        Text(time).monospacedDigit()
                        Spacer()
                        Text(mode == .digest ? "保存済みの要点と本文から構成" : "未訳の段落は原文で再生")
                    }.font(.footnote).foregroundStyle(.secondary).padding(.horizontal)
                    transcript
                    controls
                }
            }.padding(.top,10).background(Color.sheet.ignoresSafeArea())
                .navigationTitle("論文を聞く").navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("閉じる") { voice.stop(); reading.panel = nil } }
        }
        .onAppear { voice.load(reading.paper,mode:mode) }
        .onChange(of:mode) { voice.load(reading.paper,mode:mode) }
        .onDisappear { voice.stop() }
        .onReceive(NotificationCenter.default.publisher(for:AVAudioSession.interruptionNotification)) { note in
            if (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.began.rawValue {
                voice.stop()
            }
        }
    }
    private var transcript: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment:.leading,spacing:8) {
                    ForEach(voice.lines.indices,id:\.self) { i in
                        let line = voice.lines[i]
                        Button { voice.seek(i) } label:{
                            VStack(alignment:.leading,spacing:6) {
                                Text("p. \(line.page)").font(.caption.weight(.semibold)).foregroundStyle(Color.ink)
                                marked(line.text,i).lineSpacing(6)
                            }.padding(14).frame(maxWidth:.infinity,alignment:.leading)
                                .background(Color.ink.opacity(i == voice.index ? 0.13 : 0),in:RoundedRectangle(cornerRadius:14))
                        }.buttonStyle(.plain).id(i)
                    }
                }.padding(.horizontal,14)
            }.onChange(of:voice.index) { proxy.scrollTo(voice.index,anchor:.center) }
        }
    }
    private func marked(_ text: String,_ i: Int) -> Text {
        var value = AttributedString(text)
        if i == voice.index, let highlight = voice.highlight, let r = Range(highlight,in:text),
           let mark = Range(r,in:value) {
            value[mark].backgroundColor = Color.yellow.opacity(0.48)
        }
        return Text(value)
    }
    private var controls: some View {
        VStack(spacing:4) {
            Slider(value:Binding(get:{Double(voice.index)},set:{voice.seek(Int($0))}),
                   in:0...Double(max(1,voice.lines.count-1)),step:1)
                .disabled(voice.lines.count < 2).accessibilityLabel("再生位置")
            HStack {
                Menu {
                    ForEach([0.75,1.0,1.15,1.25,1.5,1.75],id:\.self) { rate in
                        Button("\(rate.formatted()) 倍") { voice.speed = rate; voice.seek(voice.index) }
                    }
                } label:{ Text("\(voice.speed.formatted())×").font(.headline).frame(minWidth:50,minHeight:44) }
                Spacer()
                Button { voice.seek(voice.index-1) } label:{ Image(systemName:"backward.end.fill").frame(width:44,height:44) }
                    .accessibilityLabel("前の文")
                Button { voice.toggle() } label:{ Image(systemName:voice.playing ? "pause.fill" : "play.fill")
                    .frame(width:58,height:58).background(Color.ink,in:Circle()).foregroundStyle(Color.sheet) }
                    .accessibilityLabel(voice.playing ? "一時停止" : "再生")
                Button { voice.seek(voice.index+1) } label:{ Image(systemName:"forward.end.fill").frame(width:44,height:44) }
                    .accessibilityLabel("次の文")
                Spacer()
                if voice.lines.indices.contains(voice.index) {
                    Button("p. \(voice.lines[voice.index].page)") { reading.cite(voice.lines[voice.index].page) }
                        .font(.subheadline).frame(minWidth:50,minHeight:44)
                }
            }.font(.title3)
        }.padding(.horizontal,20).padding(.bottom,12).background(.regularMaterial)
    }
}
