// Vá dist/tet/index.html ngay sau `vite build` (được gọi từ package.json:build).
//
// Vấn đề: dist/tet/index.html giữ nguyên 3 thẻ
//   <script src="/tet/js/carousel.js?v=2" defer></script> (và deals.js, products.js)
// trong khi trang có <base href="https://ccong-xuan-2027...workers.dev/"> → 3 request
// này bay về workers.dev → 404 → `createDeals is not defined` → script khởi tạo gãy
// → bấm "MỞ CỔNG ĐÓN XUÂN" không có tác dụng (hiệu ứng không chạy).
//
// Cách vá: bỏ 3 thẻ hỏng, chèn một loader đồng bộ (sync XHR) nạp đúng 3 file
// bản Việt hoá (giá ₫, ưu đãi, dịch vụ studio) từ /tet/js/ trên chính website,
// chạy TRƯỚC mọi script defer nên không có race với journey.js.
import { readFile, writeFile } from "node:fs/promises";

const FILE = new URL("../dist/tet/index.html", import.meta.url);
let html = await readFile(FILE, "utf8");

const BROKEN =
  /<script src="\/tet\/js\/(?:carousel|deals|products)\.js\?v=2" defer><\/script>/g;
const LOADER_MARK = 'location.origin + "/tet/js/"';

const LOADER = `<script>
  // Ba script bản Việt hoá của studio (giá ₫, ưu đãi, dịch vụ) nằm ở /tet/js/.
  // Thẻ <base> trỏ về bản gốc nên đường dẫn tương đối không trúng nguồn — nạp
  // tuyệt đối theo origin hiện tại, đồng bộ để chạy trước mọi script defer.
  (function () {
    var names = ["carousel", "deals", "products"];
    for (var i = 0; i < names.length; i++) {
      try {
        var xhr = new XMLHttpRequest();
        xhr.open("GET", location.origin + "/tet/js/" + names[i] + ".js?v=2", false);
        xhr.send();
        if (xhr.status === 200) window.eval(xhr.responseText);
      } catch (e) { /* offline: trang vẫn chạy, popup ưu đãi sẽ bỏ qua */ }
    }
  })();
</script>`;

const brokenCount = (html.match(BROKEN) || []).length;
html = html.replace(BROKEN, "");
const alreadyPatched = html.includes(LOADER_MARK);

if (brokenCount === 0 && alreadyPatched) {
  console.log("patch-tet-dist: dist/tet/index.html đã được vá trước đó, bỏ qua.");
} else if (brokenCount === 0) {
  console.log("patch-tet-dist: không còn thẻ /tet/js hỏng — không cần vá.");
} else {
  const marker = '<script src="js/login.js?v=1" defer></script>';
  if (!html.includes(marker)) {
    console.warn(
      `patch-tet-dist: CẢNH BÁO — thấy ${brokenCount} thẻ /tet/js hỏng nhưng không tìm thấy mốc js/login.js; không chèn loader.`,
    );
  } else {
    html = html.replace(
      marker,
      LOADER + "\n  " + marker,
    );
    await writeFile(FILE, html);
    console.log(
      `patch-tet-dist: đã bỏ ${brokenCount} thẻ /tet/js hỏng và chèn loader đồng bộ vào dist/tet/index.html.`,
    );
  }
}
