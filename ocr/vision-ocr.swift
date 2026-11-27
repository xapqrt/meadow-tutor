// Instant first-pass OCR with Apple's on-device Vision framework (Neural Engine): a whole scanned module in seconds.
// Usage: vision-ocr <file.pdf> [1,2,5]   -> one JSON line per page: {"n": 3, "text": "..."}
// Maths can come out flattened (x2 for x²); the PaddleOCR-VL worker upgrades pages afterwards, most important first.
import AppKit
import Foundation
import PDFKit
import Vision

let args = CommandLine.arguments
guard args.count >= 2, let doc = PDFDocument(url: URL(fileURLWithPath: args[1])) else {
    FileHandle.standardError.write("usage: vision-ocr file.pdf [pages]\n".data(using: .utf8)!)
    exit(2)
}
let pages: [Int] = args.count > 2
    ? args[2].split(separator: ",").compactMap { Int($0) }.filter { $0 >= 1 && $0 <= doc.pageCount }
    : Array(stride(from: 1, through: doc.pageCount, by: 1))

// 1. render (PDFKit is not thread-safe: one page at a time; this part is fast)
var images: [(Int, CGImage)] = []
for n in pages {
    guard let page = doc.page(at: n - 1) else { continue }
    let box = page.bounds(for: .mediaBox)
    let scale = 2200.0 / max(box.width, 1)  // ~2200 px wide: sharp enough for small print and subscripts
    let size = NSSize(width: box.width * scale, height: box.height * scale)
    let img = page.thumbnail(of: size, for: .mediaBox)
    if let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) { images.append((n, cg)) }
}

// 2. recognise all pages in parallel
let lock = NSLock()
let out = FileHandle.standardOutput
DispatchQueue.concurrentPerform(iterations: images.count) { i in
    let (n, cg) = images[i]
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = false  // keep symbols and variable names as printed
    req.recognitionLanguages = ["en-US"]
    try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
    let obs = (req.results ?? []).sorted {  // reading order: top to bottom, then left to right
        abs($0.boundingBox.midY - $1.boundingBox.midY) > 0.008 ? $0.boundingBox.midY > $1.boundingBox.midY : $0.boundingBox.minX < $1.boundingBox.minX
    }
    var lines: [String] = []
    var lastY: CGFloat = 2
    for o in obs {
        guard let s = o.topCandidates(1).first?.string else { continue }
        if abs(o.boundingBox.midY - lastY) <= 0.008, !lines.isEmpty { lines[lines.count - 1] += "  " + s } else { lines.append(s) }
        lastY = o.boundingBox.midY
    }
    let json = try! JSONSerialization.data(withJSONObject: ["n": n, "text": lines.joined(separator: "\n")])
    lock.lock()
    out.write(json)
    out.write("\n".data(using: .utf8)!)
    lock.unlock()
}
