// Reads the text of a scanned PDF with the text recognition that is built into macOS (Vision). Local: nothing leaves this Mac.
// Usage: swift ocr.swift <file.pdf>   -> the text of each page on standard output, pages apart by a form feed.
import Foundation
import PDFKit
import Vision

let maxPages = 30
guard CommandLine.arguments.count == 2, let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])) else {
  FileHandle.standardError.write("not a PDF\n".data(using: .utf8)!); exit(2)
}
var out: [String] = []
var skipped = max(0, doc.pageCount - maxPages) // pages that are not read are counted, never hidden
for n in 0..<min(doc.pageCount, maxPages) {
  guard let page = doc.page(at: n) else { skipped += 1; continue }
  let box = page.bounds(for: .mediaBox)
  let scale: CGFloat = 2.5 // about 180 dots per inch
  let w = Int(box.width * scale), h = Int(box.height * scale)
  guard w > 0, h > 0, w < 8000, h < 8000,
        let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { skipped += 1; continue }
  ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1)); ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
  ctx.scaleBy(x: scale, y: scale)
  page.draw(with: .mediaBox, to: ctx)
  guard let image = ctx.makeImage() else { skipped += 1; continue }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false // version numbers and CVE numbers must stay as printed
  try? VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
  let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
  out.append(lines.joined(separator: "\n"))
}
// The last line says how many pages were not read: "#skipped 3".
print(out.joined(separator: "\n\u{0C}\n") + "\n\u{0C}\n#skipped \(skipped)")
