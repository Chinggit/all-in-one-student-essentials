(function () {
  const sectionIds = ["about", "education", "skills", "projects", "experience", "contact"];
  const sections = sectionIds.map((id) => document.getElementById(id));
  const navLinks = document.querySelectorAll("nav a");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let navigating = false;
  let scrollTimer;
  let activeFrame;

  function navigateToSection(id) {
    const section = document.getElementById(id);
    if (!section) return;

    navigating = true;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(finishNavigation, 180);

    section.scrollIntoView({
      behavior: reduceMotion.matches ? "auto" : "smooth",
      block: "start",
    });
    history.replaceState(null, "", `#${id}`);
    setActiveNav(id);
  }

  function setActiveNav(id) {
    navLinks.forEach((link) => {
      link.classList.toggle("on", link.getAttribute("href") === `#${id}`);
    });
  }

  function updateActiveNav() {
    const viewportCenter = window.innerHeight / 2;
    let closestSection = null;
    let closestDistance = Infinity;

    sections.forEach((section) => {
      if (!section) return;

      const bounds = section.getBoundingClientRect();
      const distance =
        viewportCenter < bounds.top
          ? bounds.top - viewportCenter
          : viewportCenter > bounds.bottom
            ? viewportCenter - bounds.bottom
            : 0;

      if (distance < closestDistance) {
        closestDistance = distance;
        closestSection = section;
      }
    });

    if (closestSection) setActiveNav(closestSection.id);
  }

  function finishNavigation() {
    navigating = false;
    updateActiveNav();
  }

  function handleScroll() {
    if (navigating) {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(finishNavigation, 180);
      return;
    }

    if (!activeFrame) {
      activeFrame = requestAnimationFrame(() => {
        activeFrame = 0;
        updateActiveNav();
      });
    }
  }

  navLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      navigateToSection(link.getAttribute("href").slice(1));
    });
  });

  window.addEventListener("scroll", handleScroll, { passive: true });

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) entry.target.classList.add("in");
        });
      },
      { threshold: 0.15 },
    );

    sections.forEach((section) => {
      if (!section) return;
      section.classList.add("reveal");
      observer.observe(section);
    });
  } else {
    sections.forEach((section) => {
      if (section) section.classList.add("reveal", "in");
    });
  }

  updateActiveNav();
})();

(function () {
  const root = document.documentElement;
  const themeButtons = document.querySelectorAll(".tg");

  function currentTheme() {
    return (
      root.getAttribute("data-theme") ||
      (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    );
  }

  function updateThemeButtons() {
    const theme = currentTheme();
    themeButtons.forEach((button) => button.setAttribute("data-mode", theme));
  }

  try {
    const savedTheme = localStorage.getItem("theme");
    if (savedTheme === "dark" || savedTheme === "light") {
      root.setAttribute("data-theme", savedTheme);
    }
  } catch (error) {
    // The theme still works for the current page when storage is unavailable.
  }

  themeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const nextTheme = currentTheme() === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", nextTheme);

      try {
        localStorage.setItem("theme", nextTheme);
      } catch (error) {
        // The selected theme remains applied until the page is reloaded.
      }

      updateThemeButtons();
    });
  });

  updateThemeButtons();
})();
