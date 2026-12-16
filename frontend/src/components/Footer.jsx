import './Footer.css';

const Footer = () => {
  return (
    <footer className="hf-footer">
      <div className="hf-footer__grid">
        {/* Brand */}
        <div>
          <div className="hf-footer__brand-name">Plan-IT</div>
          <p className="hf-footer__brand-copy">
            © {new Date().getFullYear()} Plan-IT. Hyper-Fluid Discovery for the Next Gen.
          </p>
        </div>

        {/* Platform */}
        <div>
          <h4 className="hf-footer__col-title">Platform</h4>
          <div className="hf-footer__links">
            <a href="#features" className="hf-footer__link">Features</a>
            <a href="#agents" className="hf-footer__link">AI Agents</a>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
