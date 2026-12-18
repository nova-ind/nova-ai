#pragma once
// Nova AI Single-Header C++20 2D Vector & Cartoon Framebuffer Engine (RGB24 -> FFmpeg Pipe)
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

namespace nova {

constexpr double PI = 3.14159265358979323846;

struct Vec2 {
  double x = 0.0;
  double y = 0.0;
};

struct Color {
  uint8_t r = 0, g = 0, b = 0, a = 255;
  static constexpr Color rgb(uint8_t r_, uint8_t g_, uint8_t b_, uint8_t a_ = 255) {
    return {r_, g_, b_, a_};
  }
  static constexpr Color rgba(uint8_t r_, uint8_t g_, uint8_t b_, uint8_t a_ = 255) {
    return {r_, g_, b_, a_};
  }
  static constexpr Color hex(uint32_t v, uint8_t a_ = 255) {
    return {
      static_cast<uint8_t>((v >> 16) & 0xFF),
      static_cast<uint8_t>((v >> 8) & 0xFF),
      static_cast<uint8_t>(v & 0xFF),
      a_
    };
  }
  static Color lerp(Color c1, Color c2, double t) {
    t = std::clamp(t, 0.0, 1.0);
    return {
      static_cast<uint8_t>(std::lround(c1.r + (c2.r - c1.r) * t)),
      static_cast<uint8_t>(std::lround(c1.g + (c2.g - c1.g) * t)),
      static_cast<uint8_t>(std::lround(c1.b + (c2.b - c1.b) * t)),
      static_cast<uint8_t>(std::lround(c1.a + (c2.a - c1.a) * t)),
    };
  }
};

inline void initStdoutBinary() {
#ifdef _WIN32
  _setmode(_fileno(stdout), _O_BINARY);
#endif
}

class Canvas {
public:
  int width;
  int height;
  std::vector<uint8_t> buf;

  Canvas(int w, int h) : width(w), height(h), buf(static_cast<size_t>(w) * h * 3, 0) {}

  void clear(Color c) {
    for (int i = 0; i < width * height; ++i) {
      buf[i * 3 + 0] = c.r;
      buf[i * 3 + 1] = c.g;
      buf[i * 3 + 2] = c.b;
    }
  }

  inline void blendPixel(int x, int y, Color c, double coverage = 1.0) {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    double alpha = (c.a / 255.0) * std::clamp(coverage, 0.0, 1.0);
    if (alpha <= 0.002) return;
    size_t idx = (static_cast<size_t>(y) * width + x) * 3;
    if (alpha >= 0.998) {
      buf[idx] = c.r;
      buf[idx + 1] = c.g;
      buf[idx + 2] = c.b;
      return;
    }
    double inv = 1.0 - alpha;
    buf[idx] = static_cast<uint8_t>(buf[idx] * inv + c.r * alpha);
    buf[idx + 1] = static_cast<uint8_t>(buf[idx + 1] * inv + c.g * alpha);
    buf[idx + 2] = static_cast<uint8_t>(buf[idx + 2] * inv + c.b * alpha);
  }

  void fillRect(int x, int y, int w, int h, Color c) {
    int x0 = std::max(0, x);
    int y0 = std::max(0, y);
    int x1 = std::min(width, x + w);
    int y1 = std::min(height, y + h);
    for (int py = y0; py < y1; ++py) {
      for (int px = x0; px < x1; ++px) blendPixel(px, py, c);
    }
  }

  void fillGradRectV(int x, int y, int w, int h, Color top, Color bottom) {
    int x0 = std::max(0, x);
    int y0 = std::max(0, y);
    int x1 = std::min(width, x + w);
    int y1 = std::min(height, y + h);
    double denom = std::max(1, h - 1);
    for (int py = y0; py < y1; ++py) {
      Color row = Color::lerp(top, bottom, (py - y) / denom);
      for (int px = x0; px < x1; ++px) blendPixel(px, py, row);
    }
  }

  void fillCircle(double cx, double cy, double r, Color c) {
    if (r <= 0.1) return;
    int x0 = std::max(0, static_cast<int>(std::floor(cx - r - 1)));
    int y0 = std::max(0, static_cast<int>(std::floor(cy - r - 1)));
    int x1 = std::min(width - 1, static_cast<int>(std::ceil(cx + r + 1)));
    int y1 = std::min(height - 1, static_cast<int>(std::ceil(cy + r + 1)));
    for (int py = y0; py <= y1; ++py) {
      double dy = py + 0.5 - cy;
      for (int px = x0; px <= x1; ++px) {
        double dx = px + 0.5 - cx;
        double d = std::sqrt(dx * dx + dy * dy);
        double cov = std::clamp(r + 0.65 - d, 0.0, 1.0);
        if (cov > 0.0) blendPixel(px, py, c, cov);
      }
    }
  }

  void fillEllipse(double cx, double cy, double rx, double ry, Color c) {
    if (rx <= 0.2 || ry <= 0.2) return;
    int x0 = std::max(0, static_cast<int>(std::floor(cx - rx - 1)));
    int y0 = std::max(0, static_cast<int>(std::floor(cy - ry - 1)));
    int x1 = std::min(width - 1, static_cast<int>(std::ceil(cx + rx + 1)));
    int y1 = std::min(height - 1, static_cast<int>(std::ceil(cy + ry + 1)));
    double invRx2 = 1.0 / (rx * rx);
    double invRy2 = 1.0 / (ry * ry);
    double scale = std::min(rx, ry);
    for (int py = y0; py <= y1; ++py) {
      double dy = py + 0.5 - cy;
      for (int px = x0; px <= x1; ++px) {
        double dx = px + 0.5 - cx;
        double distNorm = std::sqrt(dx * dx * invRx2 + dy * dy * invRy2);
        double cov = std::clamp((1.0 - distNorm) * scale + 0.6, 0.0, 1.0);
        if (cov > 0.0) blendPixel(px, py, c, cov);
      }
    }
  }

  void drawLine(double x0, double y0, double x1, double y1, double thickness, Color c) {
    double dx = x1 - x0;
    double dy = y1 - y0;
    double len2 = dx * dx + dy * dy;
    double r = std::max(0.6, thickness * 0.5);
    int minX = std::max(0, static_cast<int>(std::floor(std::min(x0, x1) - r - 1)));
    int maxX = std::min(width - 1, static_cast<int>(std::ceil(std::max(x0, x1) + r + 1)));
    int minY = std::max(0, static_cast<int>(std::floor(std::min(y0, y1) - r - 1)));
    int maxY = std::min(height - 1, static_cast<int>(std::ceil(std::max(y0, y1) + r + 1)));
    for (int py = minY; py <= maxY; ++py) {
      for (int px = minX; px <= maxX; ++px) {
        double t = len2 > 1e-6 ? std::clamp(((px + 0.5 - x0) * dx + (py + 0.5 - y0) * dy) / len2, 0.0, 1.0) : 0.0;
        double cx = x0 + t * dx;
        double cy = y0 + t * dy;
        double dist = std::hypot(px + 0.5 - cx, py + 0.5 - cy);
        double cov = std::clamp(r + 0.65 - dist, 0.0, 1.0);
        if (cov > 0.0) blendPixel(px, py, c, cov);
      }
    }
  }

  void fillPolygon(const std::vector<Vec2>& pts, Color c) {
    if (pts.size() < 3) return;
    double minY = pts[0].y, maxY = pts[0].y;
    for (const auto& p : pts) {
      minY = std::min(minY, p.y);
      maxY = std::max(maxY, p.y);
    }
    int yStart = std::max(0, static_cast<int>(std::floor(minY)));
    int yEnd = std::min(height - 1, static_cast<int>(std::ceil(maxY)));
    std::vector<double> nodes;
    for (int y = yStart; y <= yEnd; ++y) {
      double sy = y + 0.5;
      nodes.clear();
      size_t j = pts.size() - 1;
      for (size_t i = 0; i < pts.size(); ++i) {
        if ((pts[i].y < sy && pts[j].y >= sy) || (pts[j].y < sy && pts[i].y >= sy)) {
          double x = pts[i].x + (sy - pts[i].y) / (pts[j].y - pts[i].y) * (pts[j].x - pts[i].x);
          nodes.push_back(x);
        }
        j = i;
      }
      std::sort(nodes.begin(), nodes.end());
      for (size_t i = 0; i + 1 < nodes.size(); i += 2) {
        int x0 = std::max(0, static_cast<int>(std::ceil(nodes[i])));
        int x1 = std::min(width - 1, static_cast<int>(std::floor(nodes[i + 1])));
        for (int x = x0; x <= x1; ++x) blendPixel(x, y, c);
      }
    }
  }

  void strokePolygon(const std::vector<Vec2>& pts, double thickness, Color c, bool closed = true) {
    if (pts.size() < 2) return;
    for (size_t i = 0; i + 1 < pts.size(); ++i) {
      drawLine(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, thickness, c);
    }
    if (closed && pts.size() >= 3) {
      drawLine(pts.back().x, pts.back().y, pts.front().x, pts.front().y, thickness, c);
    }
  }

  void drawRadialGlow(double cx, double cy, double r, Color c) {
    if (r <= 1.0) return;
    int x0 = std::max(0, static_cast<int>(std::floor(cx - r)));
    int y0 = std::max(0, static_cast<int>(std::floor(cy - r)));
    int x1 = std::min(width - 1, static_cast<int>(std::ceil(cx + r)));
    int y1 = std::min(height - 1, static_cast<int>(std::ceil(cy + r)));
    for (int py = y0; py <= y1; ++py) {
      double dy = py + 0.5 - cy;
      for (int px = x0; px <= x1; ++px) {
        double dx = px + 0.5 - cx;
        double d = std::hypot(dx, dy) / r;
        if (d < 1.0) {
          double falloff = (1.0 - d) * (1.0 - d);
          blendPixel(px, py, c, falloff);
        }
      }
    }
  }

  bool writeFrame() const {
    return std::fwrite(buf.data(), 1, buf.size(), stdout) == buf.size();
  }
};

} // namespace nova
