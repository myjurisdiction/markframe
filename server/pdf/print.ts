export const margin = '16mm'
export const printCss = `
@page { size: A4; margin: ${margin}; }
* { box-sizing: border-box; animation: none !important; transition: none !important; }
body { margin: 0; font: 11pt/1.48 Arial, sans-serif; color: #202735; overflow-wrap: anywhere; }
h1,h2,h3,h4,h5,h6 { margin: 18pt 0 7pt; line-height: 1.2; break-after: avoid-page; break-inside: avoid-page; }
h1 { font-size: 23pt; } h2 { font-size: 17pt; } h3 { font-size: 14pt; }
h4,h5,h6 { font-size: 12pt; }
body > :first-child { margin-top: 0; }
p,ul,ol,blockquote,pre,table { margin: 0 0 10pt; }
p,li { orphans: 2; widows: 2; }
ul,ol { padding-left: 20pt; } li { margin: 3pt 0; }
.task-list-item { list-style: none; } input { accent-color: #5047b3; }
blockquote { border-left: 3pt solid #aca6df; padding-left: 10pt; color: #49556a; }
a { color: #4235a1; }
code { font: 9.5pt/1.45 Menlo, monospace; background: #f2f3f7; }
pre { padding: 9pt; white-space: pre-wrap; tab-size: 4; background: #f2f3f7; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; font-size: 10pt; }
th,td { border: .6pt solid #ccd1db; padding: 5pt; vertical-align: top; }
th { background: #ebedf5; text-align: left; }
tr,pre,img,.keep { page-break-inside: avoid; break-inside: avoid-page; }
img { display: block; margin: 0 auto; max-width: 100%; height: auto; }
`
