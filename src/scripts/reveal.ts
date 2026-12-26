// Whatever is below the fold comes in when it is reached.
if (!matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
  const show = new IntersectionObserver(
    (items) =>
      items.forEach((item) => {
        if (item.isIntersecting) {
          item.target.classList.remove("waiting");
          show.unobserve(item.target);
        }
      }),
    { rootMargin: "0px 0px 36px" },
  );
  document.querySelectorAll("[data-reveal]").forEach((el) => {
    if (el.getBoundingClientRect().top > innerHeight) {
      el.classList.add("waiting");
      show.observe(el);
    }
  });
}
export {};
