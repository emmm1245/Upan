<!-- 这个文件用于说明内置 qpdf 二进制文件的放置规则。 -->
# qpdf vendor files

Place qpdf runtime files here before building the Electron app:

- `win32/qpdf.exe`
- Windows qpdf runtime DLL files in the same `win32` directory
- `darwin-arm64/qpdf`, `darwin-x64/qpdf`, or `linux-x64/qpdf` when those packages are supported

The Electron build copies this directory to `process.resourcesPath/bin/qpdf`.
