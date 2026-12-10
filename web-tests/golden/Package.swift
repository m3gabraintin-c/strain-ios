// swift-tools-version: 6.0
// Runs the real StrainCore on generated cases; web-tests/engine.test.js checks docs/engine.js gives the same answers.
// Regenerate with: swift run --package-path web-tests/golden Golden > web-tests/golden.json
import PackageDescription

let package = Package(
    name: "Golden",
    platforms: [.macOS(.v15)],
    dependencies: [.package(path: "../../Packages/StrainCore")],
    targets: [.executableTarget(name: "Golden", dependencies: [.product(name: "StrainCore", package: "StrainCore")])]
)
