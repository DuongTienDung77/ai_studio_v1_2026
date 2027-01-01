function createProducts(dialog) {
  const products = [
    {
      name: "AI Fashion Studio",
      viName: "AI Fashion Studio",
      image: "images/tet/ong-do.webp",
      price: 199000,
      description:
        "Create fashion portraits with AI — áo dài, streetwear or fantasy looks, starting from a few reference photos.",
      viDescription: "Tạo ảnh thời trang bằng AI theo phong cách riêng: áo dài, streetwear hay fantasy — chỉ từ vài tấm ảnh gốc.",
    },
    {
      name: "HP Photo Pro Retouch",
      viName: "HP Photo Pro",
      image: "images/deals/camera.webp",
      price: 149000,
      description:
        "Professional grading, skin retouch and sharpening — a real darkroom workflow for your best frames.",
      viDescription: "Chỉnh màu chuyên nghiệp, retouch da, làm nét và hoàn thiện ảnh chuẩn quy trình phòng tối.",
    },
    {
      name: "Xuân Đinh Mùi Collection",
      viName: "Bộ sưu tập Xuân Đinh Mùi",
      image: "images/paper/goat.webp",
      price: 299000,
      description:
        "A complete Tết 2027 set: áo dài portraits, peach blossoms, lanterns and a lion dance finale.",
      viDescription: "Bộ ảnh Tết 2027 hoàn chỉnh: chân dung áo dài, hoa đào, đèn lồng và cảnh múa lân rực rỡ.",
    },
    {
      name: "Render LUTs",
      viName: "Render LUTs",
      image: "images/scroll/lantern.svg",
      price: 99000,
      description:
        "Cinematic color profiles you can apply to photos and videos with one tap, tuned for spring light.",
      viDescription: "Bộ LUT màu điện ảnh áp cho ảnh và video chỉ với một chạm, tinh chỉnh riêng cho ánh sáng mùa xuân.",
    },
    {
      name: "Family Tết Portraits",
      viName: "Ảnh gia đình Tết",
      image: "images/tet/mung-tuoi.webp",
      price: 249000,
      description:
        "Three generations in one glowing frame — festive backdrops with lucky envelopes and apricot blooms.",
      viDescription: "Ba thế hệ trong một khung ảnh rực rỡ — phông Tết với bao lì xì, hoa mai vàng và đèn lồng.",
    },
    {
      name: "Tết Photo Gift Set",
      viName: "Gói quà ảnh Tết",
      image: "images/paper/trao-an.webp",
      price: 129000,
      description:
        "Your spring portraits printed as postcards and folded into red envelopes, ready to gift.",
      viDescription: "Ảnh xuân in thiệp giấy, gói trong bao lì xì đỏ — món quà đầu năm sẵn sàng trao tặng.",
    },
  ];

  const template = document.getElementById("product-template");
  const grid = dialog.querySelector(".product-grid");
  const info = dialog.querySelector(".product-info");
  const browse = dialog.querySelector(".product-browse");
  const slides = dialog.querySelectorAll(".deals-track, .deals-dots, .deals-prev, .deals-next");
  let source;
  let selected;

  function fill(element, item) {
    element.querySelector("img").src = item.image;
    element.querySelector("strong").textContent = formatPrice(item.price);
  }

  function localizeView() {
    browse.querySelector("span").textContent = !slides[0].hidden
      ? translate("Browse All Services", "Xem tất cả dịch vụ")
      : !info.hidden && grid.contains(source)
        ? translate("All Services", "Tất cả dịch vụ")
        : translate("Featured Services", "Dịch vụ nổi bật");
    if (!info.hidden && selected) {
      info.querySelector("h3").textContent = translate(selected.name, selected.viName);
      info.querySelector("p").textContent = translate(selected.description, selected.viDescription);
    }
  }
  language.onChange(localizeView);

  function display(view) {
    slides.forEach(element => {
      element.hidden = view !== "featured";
    });
    grid.hidden = view !== "all";
    info.hidden = view !== "details";
    browse.classList.toggle("is-back", view !== "featured");
    localizeView();
  }

  function details(item, button) {
    source = button;
    selected = item;
    fill(info, item);
    display("details");
    info.querySelector("h3").focus({ preventScroll: true });
  }

  const carousel = createCarousel(dialog, products.slice(0, 5), {
    buildCard(item) {
      const card = template.content.firstElementChild.cloneNode(true);
      fill(card, item);
      const view = card.querySelector(".deal-view");
      language.onChange(() => {
        card.querySelector("h3").textContent = translate(item.name, item.viName);
        view.textContent = translate("View Service", "Xem dịch vụ");
        view.setAttribute("aria-label", translate("View service: " + item.name, "Xem dịch vụ: " + item.viName));
      });
      return card;
    },
    viewItem(card, item) {
      details(item, card.querySelector(".deal-view"));
    },
  });

  products.forEach(item => {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = '<img alt="" draggable="false"><span></span><strong></strong>';
    fill(button, item);
    language.onChange(() => {
      button.querySelector("span").textContent = translate(item.name, item.viName);
    });
    button.addEventListener("click", () => details(item, button));
    grid.append(button);
  });

  browse.addEventListener("click", () => {
    if (!info.hidden) {
      display(grid.contains(source) ? "all" : "featured");
      source.focus({ preventScroll: true });
    } else if (grid.hidden) {
      display("all");
      grid.firstElementChild.focus({ preventScroll: true });
    } else {
      display("featured");
    }
  });

  return createEnvelopePopup(dialog, () => {
    display("featured");
    carousel.reset();
  });
}
