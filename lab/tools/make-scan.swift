// Makes a "scanned" copy of a PDF: each page becomes one picture, so the copy has no text layer. For the sample files only.
import Foundation
import PDFKit
import AppKit
guard CommandLine.arguments.count == 3, let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])) else { exit(2) }
let out = PDFDocument()
for n in 0..<doc.pageCount {
  guard let page = doc.page(at: n) else { continue }
  let box = page.bounds(for: .mediaBox), scale: CGFloat = 2
  let size = NSSize(width: box.width * scale, height: box.height * scale)
  let image = NSImage(size: size)
  image.lockFocus()
  NSColor.white.setFill(); NSRect(origin: .zero, size: size).fill()
  if let ctx = NSGraphicsContext.current?.cgContext { ctx.scaleBy(x: scale, y: scale); page.draw(with: .mediaBox, to: ctx) }
  image.unlockFocus()
  if let p = PDFPage(image: image) { out.insert(p, at: out.pageCount) }
}
out.write(to: URL(fileURLWithPath: CommandLine.arguments[2]))
