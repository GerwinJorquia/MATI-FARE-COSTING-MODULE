class AuthView {
  _panel = document.querySelector('#auth-panel');
  _loginForm = this._panel.querySelector('[data-login-form]');
  _registerForm = this._panel.querySelector('[data-register-form]');
  _setupForm = this._panel.querySelector('[data-setup-form]');
  _message = this._panel.querySelector('[data-auth-message]');
  _loginSwitch = this._panel.querySelector('[data-login-switch]');
  _registerSwitch = this._panel.querySelector('[data-register-switch]');
  _app = document.querySelector('#app-shell');
  _navigation = document.querySelector('#dashboard-navigation');

  addHandlerLogin(handler) {
    this._loginForm.addEventListener('submit', event => {
      event.preventDefault();
      handler(Object.fromEntries(new FormData(event.currentTarget).entries()));
    });
  }

  addHandlerRegister(handler) {
    this._registerForm.addEventListener('submit', event => {
      event.preventDefault();
      handler(Object.fromEntries(new FormData(event.currentTarget).entries()));
    });
    this._registerForm.addEventListener('change', () => {
      const selectedRole = new FormData(this._registerForm).get('role');
      this._panel.querySelector('[data-registration-note]').textContent =
        selectedRole === 'PUV Operator'
          ? 'PUV Operator registrations need Admin approval before sign-in.'
          : 'Commuters can request a point-to-point fare after registration.';
    });
  }

  addHandlerSetup(handler) {
    this._setupForm.addEventListener('submit', event => {
      event.preventDefault();
      handler(Object.fromEntries(new FormData(event.currentTarget).entries()));
    });
  }

  addHandlerShowRegister(handler) {
    this._panel.querySelector('[data-show-register]').addEventListener('click', handler);
  }

  addHandlerShowLogin(handler) {
    this._panel.querySelector('[data-show-login]').addEventListener('click', handler);
  }

  addHandlerLogout(handler) {
    document.querySelector('#sign-out').addEventListener('click', handler);
  }

  addHandlerDashboardNavigation() {
    this._navigation.addEventListener('click', event => {
      const button = event.target.closest('[data-dashboard-section]');
      if (!button || button.closest('[hidden]')) return;
      this.showDashboardSection(button.dataset.dashboardSection);
    });
  }

  showDashboardSection(sectionId) {
    const button = [...this._navigation.querySelectorAll('[data-dashboard-section]')]
      .find(item => !item.closest('[hidden]') && item.dataset.dashboardSection === sectionId);
    const section = document.getElementById(sectionId);
    if (!button || !section) return;

    document.querySelectorAll('[data-dashboard-section-panel]').forEach(panel => {
      panel.hidden = panel !== section;
    });
    document.querySelectorAll('[data-dashboard-section-companion]').forEach(companion => {
      companion.hidden = companion.dataset.dashboardSectionCompanion !== sectionId;
    });
    this._navigation.querySelectorAll('[data-dashboard-section]').forEach(item => {
      if (item === button) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
  }

  showLogin(setupRequired, message = '', type = 'error') {
    this._panel.hidden = false;
    this._app.hidden = true;
    this._loginForm.hidden = setupRequired;
    this._registerForm.hidden = true;
    this._setupForm.hidden = !setupRequired;
    this._loginSwitch.hidden = setupRequired;
    this._registerSwitch.hidden = true;
    this._panel.querySelector('#auth-heading').textContent =
      setupRequired ? 'Create your account' : 'Sign in';
    this._panel.querySelector('[data-auth-intro]').textContent = setupRequired
      ? 'Create the first Admin account to set up this system.'
      : 'Sign in to use the Mati City fare system.';
    this.showMessage(message, type);
  }

  showRegister(message = '', type = 'error') {
    this._panel.hidden = false;
    this._app.hidden = true;
    this._loginForm.hidden = true;
    this._registerForm.hidden = false;
    this._setupForm.hidden = true;
    this._loginSwitch.hidden = true;
    this._registerSwitch.hidden = false;
    this._panel.querySelector('#auth-heading').textContent = 'Create an account';
    this._panel.querySelector('[data-auth-intro]').textContent =
      'Register as a Commuter or PUV Operator.';
    this.showMessage(message, type);
  }

  showApp(user) {
    const isCommuter = user.role === 'Commuter';
    const isOperator = user.role === 'PUV Operator';
    const isAdmin = user.role === 'Admin';
    this._panel.hidden = true;
    this._app.hidden = false;
    this._navigation.hidden = false;
    this._navigation.querySelectorAll('[data-dashboard-links]').forEach(links => {
      links.hidden = links.dataset.dashboardLinks !== user.role;
    });
    this._navigation.querySelectorAll('[data-dashboard-section]').forEach(button => {
      button.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-dashboard-section-panel]').forEach(panel => {
      panel.hidden = true;
    });
    document.querySelectorAll('[data-dashboard-section-companion]').forEach(companion => {
      companion.hidden = true;
    });
    document.querySelector('#signed-in-user').textContent =
      `Signed in: ${user.username} (${user.role})`;
    document.querySelector('#welcome-heading').textContent = isAdmin
      ? 'Admin dashboard'
      : isCommuter ? 'Plan a Mati City trip' : 'Fare and transaction overview';
    document.querySelector('#commuter-dashboard').hidden = !isCommuter;
    document.querySelector('#operator-dashboard').hidden = !isOperator;
  }

  showMessage(message, type = 'error') {
    this._message.textContent = message;
    this._message.className = `message ${type}`;
  }

  resetForms() {
    this._loginForm.reset();
    this._registerForm.reset();
    this._setupForm.reset();
  }
}

export default new AuthView();
