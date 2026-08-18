/**
 * Dashboard client script.
 *
 * Inlined into the generated HTML. Vanilla, dependency-free, and small enough
 * to read in one sitting — this file ships to clients, so it should not be a
 * bundle nobody can audit.
 *
 * It provides exactly three behaviours:
 *   1. Theme toggle, persisted to localStorage, defaulting to the OS setting.
 *   2. Table search and priority filtering, with an honest empty state.
 *   3. Click-to-copy on the paste-ready title / H1 / meta description blocks.
 *
 * Everything else — charts, layout, disclosure — is pure HTML and CSS, so the
 * dashboard remains fully readable with JavaScript disabled.
 */
export const DASHBOARD_SCRIPT = `
(function () {
  'use strict';

  // --- Theme ---------------------------------------------------------------
  var root = document.documentElement;
  var STORAGE_KEY = 'seo-dashboard-theme';

  function applyTheme(theme) {
    if (theme === 'light' || theme === 'dark') {
      root.setAttribute('data-theme', theme);
    } else {
      root.removeAttribute('data-theme');
    }
  }

  try {
    applyTheme(localStorage.getItem(STORAGE_KEY));
  } catch (error) {
    // Private browsing can throw on localStorage access; the OS theme is a
    // perfectly good fallback, so this is not worth surfacing.
  }

  var themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      var current = root.getAttribute('data-theme') || (prefersDark ? 'dark' : 'light');
      var next = current === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(STORAGE_KEY, next); } catch (error) { /* ignore */ }
    });
  }

  var printButton = document.getElementById('print-button');
  if (printButton) {
    printButton.addEventListener('click', function () {
      // Expand every disclosure first, so a printed copy is complete rather
      // than a page of collapsed summaries.
      var details = document.querySelectorAll('details');
      for (var i = 0; i < details.length; i++) details[i].open = true;
      window.print();
    });
  }

  // --- Table filtering -----------------------------------------------------
  var scopes = document.querySelectorAll('[data-filter-scope]');

  for (var s = 0; s < scopes.length; s++) {
    (function (scope) {
      var name = scope.getAttribute('data-filter-scope');
      var table = document.querySelector('[data-filter-table="' + name + '"]');
      var emptyState = document.querySelector('[data-filter-empty="' + name + '"]');
      if (!table) return;

      var searchInput = scope.querySelector('[data-filter-search]');
      var chips = scope.querySelectorAll('[data-filter-key]');
      var activeFilter = { key: null, value: 'all' };

      function apply() {
        var term = searchInput && searchInput.value
          ? searchInput.value.trim().toLowerCase()
          : '';
        var rows = table.querySelectorAll('tbody tr');
        var visible = 0;

        for (var r = 0; r < rows.length; r++) {
          var row = rows[r];
          var haystack = row.getAttribute('data-search') || row.textContent.toLowerCase();
          var matchesTerm = term === '' || haystack.indexOf(term) !== -1;
          var matchesFilter =
            activeFilter.value === 'all' ||
            !activeFilter.key ||
            row.getAttribute('data-' + activeFilter.key) === activeFilter.value;

          var show = matchesTerm && matchesFilter;
          row.hidden = !show;
          if (show) visible++;
        }

        if (emptyState) emptyState.hidden = visible !== 0;
      }

      if (searchInput) searchInput.addEventListener('input', apply);

      for (var c = 0; c < chips.length; c++) {
        (function (chip) {
          chip.addEventListener('click', function () {
            for (var k = 0; k < chips.length; k++) {
              chips[k].setAttribute('aria-pressed', String(chips[k] === chip));
            }
            activeFilter = {
              key: chip.getAttribute('data-filter-key'),
              value: chip.getAttribute('data-filter-value')
            };
            apply();
          });
        })(chips[c]);
      }
    })(scopes[s]);
  }

  // --- Copy to clipboard ---------------------------------------------------
  var copyBlocks = document.querySelectorAll('.copy-block');

  for (var b = 0; b < copyBlocks.length; b++) {
    (function (block) {
      block.setAttribute('role', 'button');
      block.setAttribute('tabindex', '0');
      block.setAttribute('title', 'Click to copy');

      function copy() {
        var text = block.textContent || '';
        var done = function () {
          var original = block.getAttribute('title');
          block.setAttribute('title', 'Copied');
          block.style.borderColor = 'var(--positive)';
          setTimeout(function () {
            block.setAttribute('title', original || 'Click to copy');
            block.style.borderColor = '';
          }, 1200);
        };

        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, function () { /* ignore */ });
        } else {
          // file:// pages without the async clipboard API still need to work.
          var area = document.createElement('textarea');
          area.value = text;
          area.setAttribute('readonly', '');
          area.style.position = 'absolute';
          area.style.left = '-9999px';
          document.body.appendChild(area);
          area.select();
          try { document.execCommand('copy'); done(); } catch (error) { /* ignore */ }
          document.body.removeChild(area);
        }
      }

      block.addEventListener('click', copy);
      block.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          copy();
        }
      });
    })(copyBlocks[b]);
  }
})();
`.trim();
//# sourceMappingURL=script.js.map