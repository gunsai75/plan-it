import { useState, useRef, useEffect } from 'react';
import { UserAvatar, Logout } from '@carbon/icons-react';
import './Header.css';

const Header = ({ onNavigate, isLoggedIn, userName, onLogout, isHomePage, theme, onToggleTheme }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isDark = theme === 'dark';

  const navigateToSection = (event, sectionId) => {
    event.preventDefault();
    setMenuOpen(false);
    setNavMenuOpen(false);

    const scrollToSection = () => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    if (isHomePage) {
      scrollToSection();
    } else {
      onNavigate('home');
      window.setTimeout(scrollToSection, 0);
    }
  };

  return (
    <nav className={`hf-nav ${!isDark ? 'hf-nav--light' : ''}`}>
      <div className="hf-nav__pill">
        {/* Brand */}
        <a
          href="#home"
          className="hf-nav__brand"
          aria-label="Plan-IT home"
          onClick={(event) => navigateToSection(event, 'home')}
        >
          Plan-IT
        </a>

        {/* Center Links */}
        <div className={`hf-nav__links ${navMenuOpen ? 'hf-nav__links--open' : ''}`} id="primary-navigation">
          <a
            href="#home"
            className="hf-nav__link hf-nav__link--active"
            onClick={(event) => navigateToSection(event, 'home')}
          >
            Explore
          </a>
          <a
            href="#features"
            className="hf-nav__link"
            onClick={(event) => navigateToSection(event, 'features')}
          >
            Features
          </a>
          <a
            href="#agents"
            className="hf-nav__link"
            onClick={(event) => navigateToSection(event, 'agents')}
          >
            AI Agents
          </a>
        </div>

        {/* Right Side */}
        <div className="hf-nav__actions">
          <button
            type="button"
            className="hf-nav__menu-toggle"
            onClick={() => setNavMenuOpen((open) => !open)}
            aria-label={navMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={navMenuOpen}
            aria-controls="primary-navigation"
          >
            <span className="material-symbols-outlined">
              {navMenuOpen ? 'close' : 'menu'}
            </span>
          </button>

          {/* Theme Toggle — only on homepage */}
          {isHomePage && (
            <button
              className="hf-nav__theme-toggle"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Light mode' : 'Dark mode'}
            >
              <span className="material-symbols-outlined">
                {isDark ? 'light_mode' : 'dark_mode'}
              </span>
            </button>
          )}

          {!isLoggedIn ? (
            <>
              <button
                className="hf-nav__login-btn"
                onClick={() => onNavigate('login')}
              >
                Login
              </button>
              <button
                className="hf-nav__signup-btn"
                onClick={() => onNavigate('signup')}
              >
                Sign Up
              </button>
            </>
          ) : (
            <div className="hf-nav__profile" ref={menuRef}>
              <button
                className="hf-nav__avatar-btn"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="Profile menu"
              >
                <UserAvatar size={22} />
                <span className="hf-nav__user-name">{userName || 'User'}</span>
              </button>

              {menuOpen && (
                <div className="hf-nav__dropdown">
                  <div className="hf-nav__dropdown-header">
                    <UserAvatar size={24} />
                    <span className="hf-nav__dropdown-name">{userName || 'User'}</span>
                  </div>
                  <div className="hf-nav__dropdown-divider" />
                  <button
                    className="hf-nav__dropdown-item"
                    onClick={() => { setMenuOpen(false); onNavigate('planner'); }}
                  >
                    🗺️ Trip Planner
                  </button>
                  <button
                    className="hf-nav__dropdown-item"
                    onClick={() => { setMenuOpen(false); onNavigate('chat'); }}
                  >
                    💬 AI Chat
                  </button>
                  <button
                    className="hf-nav__dropdown-item hf-nav__dropdown-logout"
                    onClick={() => { setMenuOpen(false); onLogout(); }}
                  >
                    <Logout size={16} />
                    Log Out
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Header;
