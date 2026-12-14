(() => {
  const form = document.getElementById('portal-login-form');
  const engineerInput = document.getElementById('portal-engineer-id');
  const keyInput = document.getElementById('portal-access-key');
  const toggleVisBtn = document.getElementById('portal-toggle-vis');
  const errorBox = document.getElementById('portal-error');
  const submitBtn = document.getElementById('portal-submit-btn');
  const portalGate = document.getElementById('portal-gate');
  const appRoot = document.getElementById('app-root');

  let isSubmitting = false;

  function showError(msg) {
    if (!errorBox) return;
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    if (!errorBox) return;
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function loadStylesheet(href) {
    return new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.onload = () => resolve();
      link.onerror = () => reject(new Error('Failed to load workspace stylesheet.'));
      document.head.appendChild(link);
    });
  }

  function loadScriptSequential(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Failed to initialize module: ${src}`));
      document.body.appendChild(script);
    });
  }

  if (toggleVisBtn && keyInput) {
    toggleVisBtn.addEventListener('click', () => {
      const isHidden = keyInput.type === 'password';
      keyInput.type = isHidden ? 'text' : 'password';
      toggleVisBtn.textContent = isHidden ? 'Hide' : 'Show';
      toggleVisBtn.setAttribute('aria-label', isHidden ? 'Hide access key' : 'Show access key');
      keyInput.focus();
    });
  }

  if (form) {
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (isSubmitting) return;
      clearError();

      const passcode = keyInput ? keyInput.value.trim() : '';
      const engineerId = engineerInput ? engineerInput.value.trim() : '';

      if (!passcode) {
        showError('Please enter your workspace access key.');
        if (keyInput) keyInput.focus();
        return;
      }

      isSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Verifying credentials...';
      }

      try {
        const authRes = await fetch('/api/auth/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'PortalGateway'
          },
          body: JSON.stringify({ passcode })
        });

        const authData = await authRes.json().catch(() => ({}));
        if (!authRes.ok || !authData.ok || !authData.token) {
          showError(authData.error || 'Authentication failed. Please verify your workspace access key.');
          if (keyInput) {
            keyInput.value = '';
            keyInput.focus();
          }
          isSubmitting = false;
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Sign In to Benchmark Workspace';
          }
          return;
        }

        // Keep session token strictly in JS memory (cleared on reload)
        const sessionToken = String(authData.token);
        window.__PORTAL_SESSION_TOKEN__ = sessionToken;

        if (submitBtn) submitBtn.textContent = 'Loading runtime environment...';

        const shellRes = await fetch('/api/app-shell', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${sessionToken}`,
            'X-Requested-With': 'PortalGateway'
          }
        });

        const shellData = await shellRes.json().catch(() => ({}));
        if (!shellRes.ok || !shellData.ok || typeof shellData.html !== 'string') {
          throw new Error(shellData.error || 'Unable to load workspace shell.');
        }

        if (shellData.css) {
          await loadStylesheet(shellData.css);
        }

        if (appRoot) {
          appRoot.innerHTML = shellData.html;
        }

        // Remove portal lock and hide sign-in gate cleanly
        if (portalGate) portalGate.classList.add('hidden');
        document.body.classList.remove('portal-locked');

        // Pre-fill engineer ID into the naming input if user provided one on the portal
        if (engineerId) {
          const nameEl = document.getElementById('input-name');
          if (nameEl && !nameEl.value) {
            nameEl.value = engineerId.split('@')[0].slice(0, 16);
          }
        }

        const scripts = Array.isArray(shellData.scripts) ? shellData.scripts : [];
        for (const src of scripts) {
          await loadScriptSequential(src);
        }

        // Focus the naming input once workspace mounts
        const nameInputEl = document.getElementById('input-name');
        if (nameInputEl) nameInputEl.focus();
      } catch (err) {
        showError((err && err.message) || 'Network error while connecting to gateway.');
        isSubmitting = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Sign In to Benchmark Workspace';
        }
      }
    });
  }
})();
