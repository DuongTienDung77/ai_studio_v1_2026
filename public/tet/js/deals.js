function createDeals(dialog) {
  const offers = [
    {
      name: "AI Fashion Studio",
      subtitle: "Spring Look Package",
      viName: "AI Fashion Studio",
      viSubtitle: "Gói tạo ảnh xuân",
      image: "images/tet/ong-do.webp",
      price: 400000,
      sale: 240000,
      code: "XUAN2027",
    },
    {
      name: "HP Photo Pro",
      subtitle: "30-frame retouch",
      viName: "HP Photo Pro",
      viSubtitle: "Hoàn thiện 30 ảnh",
      image: "images/deals/camera.webp",
      price: 300000,
      sale: 210000,
      code: "HPPHOTO30",
    },
    {
      name: "Đinh Mùi Collection",
      subtitle: "Áo dài + Tết scenery",
      viName: "Bộ sưu tập Đinh Mùi",
      viSubtitle: "Áo dài + phông Tết",
      image: "images/paper/goat.webp",
      price: 600000,
      sale: 420000,
      code: "DINHMUI",
    },
    {
      name: "Family Tết Portraits",
      subtitle: "For the whole household",
      viName: "Ảnh gia đình Tết",
      viSubtitle: "Cho cả gia đình",
      image: "images/tet/mung-tuoi.webp",
      price: 500000,
      sale: 350000,
      code: "SUMVAYY",
    },
    {
      name: "Render LUTs Tết",
      subtitle: "Apricot bloom pack",
      viName: "Render LUTs Tết",
      viSubtitle: "Bộ LUT hoa mai",
      image: "images/scroll/lantern.svg",
      price: 120000,
      sale: 60000,
      code: "LUT50",
    },
  ];

  const template = document.getElementById("deal-template");
  const status = dialog.querySelector('[role="status"]');
  let expanded;
  let copied = false;

  function copyLabel() {
    return copied ? translate("Copied!", "Đã sao chép!") : translate("Copy code", "Sao chép mã");
  }

  function toggleDetails(card, show) {
    expanded = show ? card : null;
    card.querySelector(".deal-details").hidden = !show;
    card.querySelector(".deal-summary").hidden = show;
    copied = false;
    card.querySelector(".deal-copy").textContent = copyLabel();
  }

  async function copyCode(card) {
    const input = card.querySelector("input");
    try {
      await navigator.clipboard.writeText(input.value);
      if (expanded !== card) return;
      copied = true;
      card.querySelector(".deal-copy").textContent = copyLabel();
      status.textContent = translate("Promo code copied.", "Đã sao chép mã ưu đãi.");
    } catch {
      input.select();
      status.textContent = translate(
        "Promo code selected. Copy it from the field.",
        "Mã đã được chọn. Hãy sao chép mã trong ô.",
      );
    }
  }

  function buildCard(offer) {
    const card = template.content.firstElementChild.cloneNode(true);
    card.querySelector("img").src = offer.image;
    card.querySelector(".deal-discount").textContent = "-" + Math.round(100 * (1 - offer.sale / offer.price)) + "%";
    card.querySelector("s").textContent = formatPrice(offer.price);
    card.querySelector("strong").textContent = formatPrice(offer.sale);
    const saving = formatPrice(offer.price - offer.sale);
    card.querySelector("input").value = offer.code;
    const view = card.querySelector(".deal-view");
    language.onChange(() => {
      card.querySelector("h3").textContent = translate(offer.name, offer.viName);
      card.querySelector(".deal-subtitle").textContent = translate(offer.subtitle, offer.viSubtitle);
      card.querySelector(".deal-saving").textContent = translate(
        "Save " + saving + " with this code",
        "Nhập mã để giảm " + saving,
      );
      card.querySelector("label span").textContent = translate("Promo code", "Mã ưu đãi");
      card.querySelector(".deal-copy").textContent =
        card === expanded ? copyLabel() : translate("Copy code", "Sao chép mã");
      card.querySelector(".deal-back").textContent = translate("Back to deals", "Quay lại ưu đãi");
      view.textContent = translate("View Deal", "Xem ưu đãi");
      view.setAttribute("aria-label", translate("View deal for " + offer.name, "Xem ưu đãi: " + offer.viName));
    });
    card.querySelector(".deal-copy").addEventListener("click", () => copyCode(card));
    card.querySelector(".deal-back").addEventListener("click", () => {
      toggleDetails(card, false);
      view.focus({ preventScroll: true });
    });
    return card;
  }

  const carousel = createCarousel(dialog, offers, {
    buildCard,
    viewItem(card) {
      toggleDetails(card, true);
      card.querySelector(".deal-copy").focus({ preventScroll: true });
    },
    onMove() {
      if (expanded) toggleDetails(expanded, false);
    },
  });
  return createEnvelopePopup(dialog, carousel.reset);
}
