(function () {
  function syncHashState() {
    var hashPath = decodeURIComponent(window.location.hash.slice(1));
    document.documentElement.dataset.activeHashPath = hashPath;

    document.querySelectorAll('[data-hash-path]').forEach(function (element) {
      var path = element.getAttribute('data-hash-path');
      var active = hashPath === path || hashPath.indexOf(path + '/') === 0;
      element.toggleAttribute('data-active', active);
    });

    document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
      // Leave the fumadocs docs TOC anchors alone — fumadocs manages their
      // `data-active` itself, and touching them here causes a hydration mismatch.
      if (anchor.closest('#nd-docs-layout, .blog-toc')) {
        return;
      }
      var linkPath = decodeURIComponent(anchor.getAttribute('href').slice(1));
      anchor.toggleAttribute('data-active', linkPath !== '' && linkPath === hashPath);
    });

    var demoTabs = document.querySelectorAll('.demo-tabs a');
    if (demoTabs.length && hashPath.indexOf('demos/') !== 0) {
      demoTabs[0].toggleAttribute('data-active', true);
    }

    if (hashPath) {
      var target = document.getElementById(hashPath);
      if (target) {
        var details = target.tagName === 'DETAILS' ? target : target.querySelector('details');
        if (details) {
          details.open = true;
        }
      }
    }
  }

  function wireThemeToggle() {
    var order = ['system', 'light', 'dark'];
    var mode = 'system';
    try {
      var stored = localStorage.getItem('sp-theme');
      if (stored === 'light' || stored === 'dark') {
        mode = stored;
      }
    } catch (error) {}

    function apply() {
      if (mode === 'system') {
        delete document.documentElement.dataset.theme;
      } else {
        document.documentElement.dataset.theme = mode;
      }
      document.querySelectorAll('[data-theme-toggle]').forEach(function (button) {
        button.textContent = 'theme:' + mode;
      });
    }

    document.querySelectorAll('[data-theme-toggle]').forEach(function (button) {
      button.addEventListener('click', function () {
        mode = order[(order.indexOf(mode) + 1) % order.length];
        try {
          if (mode === 'system') {
            localStorage.removeItem('sp-theme');
          } else {
            localStorage.setItem('sp-theme', mode);
          }
        } catch (error) {}
        apply();
      });
    });
    apply();
  }

  function wireNavMenu() {
    var toggle = document.getElementById('nav-menu-toggle');
    if (!toggle) {
      return;
    }
    // The links navigate client-side (Next.js <Link>), so the page doesn't
    // reload to reset the checkbox — uncheck it on select so the menu closes.
    document.querySelectorAll('.top-nav-nav a').forEach(function (link) {
      link.addEventListener('click', function () {
        toggle.checked = false;
      });
    });
  }

  function wireTracking() {
    document.addEventListener('click', function (event) {
      var element = event.target.closest('[data-track]');
      if (!element) {
        return;
      }
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: 'ui_click',
        ui_target: element.getAttribute('data-track'),
        ui_label: element.getAttribute('data-track-label') || undefined,
      });
    });
  }

  function init() {
    document.documentElement.dataset.enhanced = '';
    window.addEventListener('hashchange', syncHashState);
    syncHashState();
    wireThemeToggle();
    wireNavMenu();
    wireTracking();
  }

  if (document.readyState === 'complete') {
    init();
  } else {
    window.addEventListener('load', init);
  }
})();
