import Foundation

let pages = [
    "Journal of Examples\nAbstract. The population grew. The counts\n\nwere checked by Mistry et al.\n2013. Measurements were made in the open\n1",
    "Journal of Examples\nfield. We compared the sites.\n2. Methods\nA well-\nknown observer measured the tem-\nperature.\nResults\nThe counts were 23, 18 and 11.\n2",
    "Journal of Examples\nDiscussion\nOne observation is insufficient.\nFig. 2 | A plot of counts.\nAcknowledgements\nWe thank everyone.\nReferences\n1. Doe. Example.\n2. Smith. Another.\n3"
]
var paper = PaperParser.parse(pages, title:"Example")
let first = paper.passages.first { $0.canTranslate }!
precondition(first.section == "要旨" && first.original.contains("Mistry et al. 2013."))
precondition(first.original.contains("open field.") && first.page == 1 && first.endPage == 2)
precondition(!paper.passages.contains { $0.original.contains("Journal of Examples") })
precondition(paper.passages.contains { $0.original.contains("well-known observer measured the temperature") })
precondition(paper.figures.count == 1 && paper.figures[0].page == 3)
precondition(paper.passages.filter { $0.isReference && !$0.isHeading }.count == 2)
let main = Set(paper.chapters).subtracting(PaperParser.optionalSections)
func plan(_ op: OperationKind, pageOnly: Bool = false) -> TaskGroupPlan {
    .make(op,for:paper,sections:main,onlyPage:pageOnly,brief:true,question:"要点は？")
}
precondition(!main.contains("謝辞") && !main.contains("参考文献"))
precondition(plan(.outline).calls.isEmpty && plan(.translate).calls.count == 5)
precondition(!plan(.translate).calls.contains { $0.text.contains("Doe") || $0.text.contains("thank") })
precondition(plan(.translate,pageOnly:true).calls.count == 1)
precondition(plan(.question,pageOnly:true).calls.first?.text == first.original)
precondition(plan(.translate).reserve > 50_000)
precondition(AIRequest(kind:.translate,text:"ABCD").reserve == 19_203)
precondition(TaskGroupPlan.dollars(19_203) == "$0.020")
paper.passages[first.id].translation = "訳文"
precondition(plan(.outline).calls.first?.text == "訳文" && plan(.outline).calls.count == 1)
precondition(plan(.translate,pageOnly:true).calls.isEmpty)
paper.bookmarks.insert(1)
let restored = try JSONDecoder().decode(Paper.self, from: JSONEncoder().encode(paper))
precondition(restored.summary.stars == 1 && restored.translated == 1)
let long = String(repeating:"長いテキスト。🔭",count:2000)
let chunks = TaskGroupPlan.chunks(long)
precondition(chunks.joined() == long && chunks.allSatisfy { $0.utf8.count <= 3000 })
precondition(ServiceAddress.parse("https://my.private.chatgpt.site/") != nil)
for bad in ["http://my.chatgpt.site","https://abc.chatgpt.site@else.test","https://abc.chatgpt.site.evil.test","https://abc.chatgpt.site/api","https://abc.chatgpt.site?foo=1","https://abc.chatgpt.site:444"] {
    precondition(ServiceAddress.parse(bad) == nil)
}
let empty = PaperParser.parse(["",""],title:"Scan")
precondition(empty.count == 2 && empty.translatable == 0)
let sample = ["Nature | Vol 123 | July 2025 | 12","Article","A sample study","Author A",
              "Observations of the night sky are often made on clear evenings.",
              "Our question is which of three locations had the most stars.",
              "The sample is deliberately small to illustrate how to read a paper.",
              "The three study locations include the park and a dry hillside.",
              "Identical measures at all three locations allow a comparison.",
              "The final count was 23.",
              "Earlier studies considered a related question.","Online content","An appendix.",
              "1.","Doe, A. A study (2024).","2. Smith, B. More (2025).","3. Ray, C. Another (2023)."]
let implicit = PaperParser.parse([sample.joined(separator:"\r\n")], title:"A sample study")
precondition(implicit.chapters == ["要旨","序論","付記"])
precondition(implicit.passages.filter { $0.isReference && !$0.isHeading }.count == 3)
let labels = PaperParser.parse(["Results\nThe plot is shown below.\n" + String(repeating:"label 123\n",count:15) + "Fig. 1 | Plot."],title:"Figure")
precondition(!labels.passages.contains { $0.original.contains("label 123") } && labels.figures.count == 1)
precondition(implicit.evidence.count == 6 && implicit.reviewPlan(1).calls.count == 1)
precondition(implicit.script(.findings).isEmpty)
let listen = PaperParser.parse(["Results\nWe saw 23 stars. The next site had 11.\nDiscussion\nThe counts differ.\nReferences\n1. Doe, A. (2020)."],title:"Test")
precondition(listen.script(.findings).count == 3 && listen.script(.digest).count >= 3)
precondition(!listen.script(.all).contains { $0.text.contains("Doe") })
let readingStudy = PaperParser.parse(["Abstract\nWe compared the count of visible stars in three sites. We found fewer in town.",
    "Results\nWe observed 23 stars on the hill and 11 in town.\nDiscussion\nOne night cannot establish causation. Clouds might affect the counts. Further observations are needed."],title:"Two pages")
let evidence = readingStudy.evidence
precondition(evidence[0].page == 1 && evidence[1].page == 2 && evidence[1].quote.contains("23"))
precondition(evidence[2].quote.contains("cannot") && evidence[4].quote.contains("might") && evidence[5].quote.contains("Further"))
print("Folio core tests passed")
for path in CommandLine.arguments.dropFirst() {
    if path.hasSuffix(".folio") {
        let data = try Data(contentsOf:URL(fileURLWithPath:path))
        let (paper, ranges) = try FolioArchive.open(data)
        precondition((try? FolioArchive.open(Data(data.dropLast()))) == nil)
        precondition((try? FolioArchive.open(data + Data([0]))) == nil)
        precondition(paper.evidence.count == 6 && !paper.script(.all).isEmpty)
        print("Folio",paper.count,"pages",paper.translated,"translations",paper.extras?.visuals.count ?? 0,"visuals",ranges.count,"assets",paper.answers.count,"answers")
        continue
    }
    let body = try String(contentsOfFile:path,encoding:.utf8)
    let doc = PaperParser.parse(body.components(separatedBy:"\u{c}"),title:"fixture")
    let target = Set(doc.chapters).subtracting(PaperParser.optionalSections)
    let checks = TaskGroupPlan.make(.translate,for:doc,sections:target,onlyPage:false,brief:false)
    precondition(checks.calls.allSatisfy { $0.text.utf8.count <= 3000 })
    precondition(checks.parts.allSatisfy { !doc.passages[$0.index].isReference })
    print("Fixture",doc.count,"pages",doc.translatable,"passages",doc.figures.count,"captions",doc.chapters)
}
