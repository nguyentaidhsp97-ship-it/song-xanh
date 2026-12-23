# Sóng Xanh

Web phân tích cổ phiếu Việt Nam theo vùng Xanh (xu hướng tăng) và Đỏ (xu hướng giảm). Công cụ tham khảo kỹ thuật, không phải khuyến nghị đầu tư.

- `site/`: trang web tĩnh. `live.js` lấy giá ngay trên trình duyệt (VNDirect, bảng giá VPS), `signals.js` tính tín hiệu, `watch.js` tính mức giá cần vượt để chuyển Xanh, `portfolio.js` tính gợi ý cho mã đang nắm giữ (danh mục chỉ lưu trong trình duyệt người xem), `app.js` là giao diện.
- `tools/build_data.py`: dựng `data.json` gồm lịch sử giá, tin tức, chỉ số cơ bản và đối chiếu nguồn.
- `.github/workflows/deploy.yml`: dựng lại dữ liệu và đăng web lúc 11:37 và 15:37 các ngày giao dịch, hoặc khi có thay đổi mã nguồn.
- `test/`: chạy `node --test`.

Chạy thử: `python3 tools/build_data.py site && npx http-server site`
