# 第三方组件与许可

本项目的部分算法参考/移植自以下开源项目。分发本项目的源码或二进制时，需同时保留本文件及其中的许可声明。

## Perfect Pixel

- 来源：https://github.com/theamusing/perfectPixel
- 版本：0.1.4（pyproject.toml）
- 许可：MIT（上游 README 徽章与 pyproject.toml 声明；）
- 版权：Copyright (c) theAmusing
- 使用方式：已将其网格检测与采样算法移植为 TypeScript（`src/core/perfectPixel.ts`），未包含其 Python 源码与图片资源
- 修改说明：以梯度投影替代 FFT，使用中心/中位数采样替代 OpenCV kmeans，输出接入 Canvas 像素缓冲

```
MIT License

Copyright (c) theAmusing

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
