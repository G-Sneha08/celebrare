import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleCheck,
  Image as ImageIcon,
  LockKeyhole,
  QrCode,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const steps = [
  {
    number: "01",
    title: "Share your gallery",
    description:
      "Create an event and give guests one beautiful link to browse their photos.",
    icon: ImageIcon,
  },
  {
    number: "02",
    title: "Guests choose",
    description:
      "They select their favorite photographs and see a clear total before checkout.",
    icon: Check,
  },
  {
    number: "03",
    title: "Pay you directly",
    description:
      "Guests can pay through your UPI flow. Automatic real bank-payment verification is not currently enabled.",
    icon: QrCode,
  },
];

export default function Home() {
  return (
    <main>
      <header className="site-header">
        <Link aria-label="Celebrare home" className="brand" href="/">
          <span className="brand-mark">
            <Sparkles aria-hidden="true" size={18} />
          </span>
          <span>celebrare</span>
        </Link>
        <nav aria-label="Main navigation" className="header-nav">
          <a className="nav-anchor" href="#how-it-works">
            How it works
          </a>
          <Link className="nav-anchor" href="/login">
            Log in
          </Link>
          <Link className="button button-dark button-small" href="/register">
            Get started <ArrowUpRight aria-hidden="true" size={15} />
          </Link>
        </nav>
      </header>

      <section aria-labelledby="hero-title" className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            MADE FOR THE MOMENTS THAT MATTER
          </div>
          <h1 id="hero-title">
            Your photos.
            <br />
            <span className="serif-accent">Their memories.</span>
          </h1>
          <p className="hero-description">
            A lovely way to share event photos and get paid directly. No
            marketplace cut, no payment middleman — just your work, your way.
          </p>
          <div className="hero-actions">
            <Link className="button button-dark" href="/register">
              Start sharing <ArrowRight aria-hidden="true" size={16} />
            </Link>
            <a className="button button-quiet" href="#how-it-works">
              See how it works <ArrowDown aria-hidden="true" size={15} />
            </a>
          </div>
          <div className="hero-proof">
            <span className="proof-icon">
              <ShieldCheck aria-hidden="true" size={16} />
            </span>
            <span>Payment goes straight to your UPI</span>
            <span aria-hidden="true" className="proof-divider" />
            <span>No platform commission</span>
          </div>
        </div>

        <div aria-label="Event photo gallery preview" className="hero-art">
          <div className="photo-card photo-card-back" />
          <div className="photo-card photo-card-front">
            <div className="gallery-topline">
              <span className="gallery-brand">
                <span className="gallery-brand-dot" />
                CELEBRARE GALLERY
              </span>
              <span className="gallery-lock">
                <LockKeyhole aria-hidden="true" size={12} /> PRIVATE
              </span>
            </div>
            <div className="gallery-photo" />
            <div className="gallery-bottom">
              <div>
                <span className="gallery-caption">A day to remember</span>
                <span className="gallery-subcaption">Maya &amp; Arjun · 124 photos</span>
              </div>
              <span className="gallery-price">from ₹49</span>
            </div>
            <div className="gallery-progress">
              <span />
            </div>
          </div>
          <div className="floating-note">
            <span className="floating-note-icon">
              <CircleCheck aria-hidden="true" size={17} />
            </span>
            <span>
              <strong>Paid directly</strong>
              <small>UPI payment flow</small>
            </span>
          </div>
          <div aria-hidden="true" className="art-sparkle sparkle-one">
            ✳
          </div>
          <div aria-hidden="true" className="art-sparkle sparkle-two">
            ✳
          </div>
        </div>
        <a aria-label="Scroll to learn how it works" className="scroll-cue" href="#how-it-works">
          <span>SCROLL TO EXPLORE</span>
          <ArrowDown aria-hidden="true" size={14} />
        </a>
      </section>

      <section aria-label="Platform benefits" className="benefit-strip">
        <div>
          <span className="benefit-icon">
            <ArrowUpRight aria-hidden="true" size={17} />
          </span>
          <span><strong>100%</strong> direct to you</span>
        </div>
        <span className="benefit-rule" />
        <div>
          <span className="benefit-icon">
            <ShieldCheck aria-hidden="true" size={17} />
          </span>
          <span>UPI payments supported</span>
        </div>
        <span className="benefit-rule" />
        <div>
          <span className="benefit-icon">
            <LockKeyhole aria-hidden="true" size={17} />
          </span>
          <span>Private downloads, always</span>
        </div>
      </section>

      <section aria-labelledby="steps-title" className="steps-section" id="how-it-works">
        <div className="section-heading">
          <span className="eyebrow">SIMPLE BY DESIGN</span>
          <h2 id="steps-title">
            From shutter to <span className="serif-accent">shareable.</span>
          </h2>
          <p>Everything you need to deliver the moments — and keep your business yours.</p>
        </div>
        <div className="steps-grid">
          {steps.map(({ number, title, description, icon: Icon }) => (
            <article className="step-card" key={number}>
              <div className="step-top">
                <span className="step-number">{number}</span>
                <span className="step-icon"><Icon aria-hidden="true" size={19} /></span>
              </div>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="promise-title" className="promise-section">
        <div className="promise-decoration" aria-hidden="true">✳</div>
        <div className="promise-content">
          <span className="eyebrow">A BETTER WAY TO DELIVER</span>
          <h2 id="promise-title">
            Your work deserves
            <br />
            <span className="serif-accent">a direct connection.</span>
          </h2>
          <p>
            No marketplace commissions. No false promises of instant payment
            confirmation. Just a secure gallery and a clear path from your
            camera to the people in the frame.
          </p>
          <Link className="button button-light" href="/register">
            Create your free account <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </div>
        <div aria-hidden="true" className="promise-stamp">
          <span>MADE FOR</span>
          <strong>YOUR<br />MOMENTS</strong>
          <Sparkles size={16} />
        </div>
      </section>

      <footer className="site-footer">
        <Link aria-label="Celebrare home" className="brand footer-brand" href="/">
          <span className="brand-mark">
            <Sparkles aria-hidden="true" size={16} />
          </span>
          <span>celebrare</span>
        </Link>
        <span>Beautiful memories. Payments that go directly to you.</span>
        <div className="footer-links">
          <Link href="/login">Log in</Link>
          <Link href="/register">Create account</Link>
        </div>
      </footer>
    </main>
  );
}
