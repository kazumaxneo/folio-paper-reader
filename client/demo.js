function examplePaper() {
  const rows = [
    {
      s: '抄録', se: 'Abstract', p: 1,
      e: 'How does a brighter night sky change the outline of a constellation? We showed the same pattern of 24 stars against three backgrounds. As the background grew brighter, observers lost sight of the faint stars that connected two groups of bright stars.',
      j: '夜空が明るくなると、星座の輪郭はどう変わるのか。24個の星を同じ位置に配置し、背景の明るさを3段階に変えて観察者に示した。背景が明るくなるにつれて、明るい星の二つの集まりをつなぐ、かすかな星が見えなくなった。'
    },
    {
      s: '背景', se: 'Background', p: 1,
      e: 'A single faint star can mark the bend in a long arc. If that star disappears from view, the arc may look like two short lines. We therefore examined which stars remained visible as well as how many.',
      j: '弧を描いて長く連なる星の列で、たった一つの暗い星が曲がり角の目印になることがある。その星が見えなくなると、弧は短い2本の線に見えるかもしれない。そこで、見える星の数に加え、どの星が見え続けるかを調べた。'
    },
    {
      s: '観察方法', se: 'Methods', p: 1,
      e: 'We prepared three images of an imaginary constellation. The positions and brightness of the stars were identical in all three images. Only the brightness of the uniform background changed.',
      j: '架空の星座を描いた画像を3枚用意した。どの画像でも星の位置と明るさは同じにし、画面全体に均一に広がる背景の明るさだけを変えた。'
    },
    {
      s: '観察方法', se: 'Methods', p: 1,
      e: 'Twelve observers viewed the images individually on the same display. Each observer marked every visible star and then drew a line through the stars that appeared to form a continuous arc. We varied the order of the images across observers.',
      j: '12人の観察者が、同じディスプレイで一人ずつ画像を見た。各自が見えた星すべてに印を付け、続いて、一続きの弧を描いているように見える星を線で結んだ。画像の提示順は観察者ごとに変えた。'
    },
    {
      s: '結果', se: 'Results', p: 2,
      e: 'The median number of stars marked was 23 on the darkest background, 18 on the intermediate background and 11 on the brightest background. All 12 observers marked the four brightest stars in every image.',
      j: '観察者が印を付けた星の数の中央値は、背景が最も暗いときに23個、中間の明るさで18個、最も明るいときに11個であった。最も明るい4個の星には、どの画像でも12人全員が印を付けた。'
    },
    {
      s: '結果', se: 'Results', p: 2,
      e: 'On the darkest background, 10 observers drew one continuous arc. On the brightest background, only 2 did so. The most frequent break occurred at a pair of faint stars near the middle of the arc.',
      j: '背景が最も暗いときには10人が一続きの弧を描いた。最も明るいときに同じ弧を描いたのは2人だけであった。線が最もよく途切れたのは、弧の中央付近に並ぶ2個の暗い星の位置であった。'
    },
    {
      s: '考察', se: 'Discussion', p: 2,
      e: 'The brightest stars remained visible even when the arc was difficult to trace. The position of a faint star may therefore matter when we describe the shape of a constellation. The images had a uniform background, so this comparison leaves open how a patch of light near the horizon would affect the same pattern.',
      j: '弧をたどるのが難しくなっても、特に明るい星は見えていた。星座の形を捉えるうえでは、暗い星がどこにあるかも重要と考えられる。今回の画像では背景を均一にしたため、地平線近くの一部だけが明るい場合に、同じ星の並びがどう見えるかは明らかでない。'
    }
  ]
  return {
    id: 'demo', demo: true, bytes: samplePDF(rows),
    title: '夜空の明るさと星座の見え方',
    titleEn: 'Sky Brightness and the Shape of a Constellation',
    note: '本文と観察データは、表示用に作成した架空の例です。',
    noteEn: 'This sample article and its data are fictional.',
    count: 2, total: rows.length,
    rows: rows.map(row => ({ h: '', flag: '', ...row }))
  }
}

// Build the two-page fictional source locally so the PDF tab works offline.
function samplePDF(rows) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [4 0 R 6 0 R] /Count 2 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ]
  const literal = text => text.replace(/[^\x20-\x7e]/g,' ').replace(/[()\\]/g,'\\$&')
  for (const n of [1,2]) {
    let body = 'BT 54 770 Td /F 18 Tf (Sky Brightness and the Shape of a Constellation) Tj\n'
    body += '0 -30 Td /F 11 Tf (Fictional example   /   '+n+' of 2) Tj\n'
    for(const r of rows.filter(x=>x.p===n)) {
      body+='0 -36 Td /F 14 Tf ('+literal(r.se||r.s)+') Tj /F 11 Tf\n'
      for(const line of literal(r.e).match(/.{1,86}(?:\s|$)/g)||[])body+='0 -18 Td ('+line+') Tj\n'
    }
    body += 'ET\n'
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 820] /Resources << /Font << /F 3 0 R >> >> /Contents '+(objects.length+2)+' 0 R >>',
      '<< /Length '+body.length+' >>\nstream\n'+body+'endstream')
  }
  let pdf='%PDF-1.4\n',xref='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
  objects.forEach((s,i)=>{
    xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n'
    pdf+=(i+1)+' 0 obj\n'+s+'\nendobj\n'
  })
  return new TextEncoder().encode(pdf+xref+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF\n')
}
