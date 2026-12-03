import Image from "next/image";
import Link from "next/link";
import localFont from "next/font/local";
import {
  ArrowRight,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
} from "lucide-react";

import { LandingBackRedirect } from "@/components/layout/landing-back-redirect";
import { BackToTop } from "@/components/layout/back-to-top";
import { BrandRibbons } from "@/components/layout/brand-ribbons";
import { HomeNavigation } from "@/components/layout/home-navigation";
import DotField from "@/components/ui/dot-field";
import styles from "./home-page.module.css";
import logoImage from "../../images/logo.png";

const montserrat = localFont({
  src: "./fonts/montserrat-latin.woff2",
  weight: "100 900",
  display: "swap",
  fallback: ["Arial", "sans-serif"],
});

const researchAreas = [
  "Machine Learning and Data Mining",
  "Image Processing and Computer Vision",
  "Internet of Things",
  "Cryptography and Network Security",
  "High Performance Computing",
  "Parallel and Distributed Systems",
  "Computer Architecture and Embedded Systems",
  "Wearable Computing and Brain–Computer Interfacing",
] as const;

const studentJourneySteps = [
  ["Apply", "Submit your research interest and supporting documents."],
  ["Review", "Move through supervisor consent and departmental review."],
  ["Research", "Keep proposals, ethics, and progress records together."],
  ["Complete", "Coordinate thesis examination, corrections, and completion."],
] as const;

export default function HomePage() {
  return (
    <div className={`${styles.page} ${montserrat.className}`}>
      <LandingBackRedirect />
      <a className={styles.skipLink} href="#main-content">
        Skip to content
      </a>

      <HomeNavigation />

      <main id="main-content" className={styles.homeMain} tabIndex={-1}>
        <section className={styles.hero}>
          <div className={styles.heroBackground} aria-hidden="true">
            <DotField
              dotRadius={3}
              dotSpacing={14}
              bulgeStrength={72}
              glowRadius={180}
              cursorRadius={340}
              sparkle={false}
              waveAmplitude={0}
              gradientFrom="rgba(120, 120, 120, 0.24)"
              gradientTo="rgba(190, 190, 190, 0.14)"
              activeGradientStops={[
                "rgba(239, 68, 68, 0.96)",
                "rgba(244, 114, 182, 0.95)",
                "rgba(96, 165, 250, 0.95)",
                "rgba(168, 85, 247, 0.94)",
              ]}
              activeDotScale={2.45}
              idleEngagement={0.52}
              glowColor="transparent"
            />
          </div>

          <div className={styles.heroContent}>
            <Image
              src={logoImage}
              alt="University of Peradeniya"
              width={144}
              height={144}
              sizes="clamp(4.75rem, min(14vw, 18svh), 9rem)"
              className={styles.heroSeal}
              preload
            />
            <h1 className={styles.heroTitle}>
              Postgraduate Student Management System
            </h1>

            <Link href="/apply" className={styles.heroAction}>
              Apply Now
            </Link>
          </div>
        </section>

        <section id="programmes" className={styles.programmeSection} tabIndex={-1}>
          <div className={styles.sectionIntro}>
            <p className={styles.sectionKicker}>Postgraduate research</p>
            <h2>Built for the full research journey.</h2>
            <p>
              The Department of Computer Engineering offers research-based
              M.Phil. and Ph.D. programmes centred on original research and a
              dissertation completed with the guidance of one or more supervisors.
            </p>
          </div>

          <div className={styles.programmeGrid}>
            <div className={`${styles.durationPanel} ${styles.slideFromLeft}`}>
              <div className={styles.durationHeading}>
                <span>Degree</span>
                <span>Full-time</span>
                <span>Part-time</span>
              </div>
              <div className={styles.durationRow}>
                <strong>M.Phil.</strong>
                <span>2 years</span>
                <span>3 years</span>
              </div>
              <div className={styles.durationRow}>
                <strong>Ph.D.</strong>
                <span>3 years</span>
                <span>4.5 years</span>
              </div>
              <a
                className={styles.sourceLink}
                href="https://www.ce.pdn.ac.lk/courses/postgraduate/"
                target="_blank"
                rel="noreferrer"
              >
                Programme details <ExternalLink aria-hidden="true" />
              </a>
            </div>
            <div
              className={`${styles.programmeIllustration} ${styles.slideFromRight}`}
              role="img"
              aria-label="Two researchers working together at a desk"
            />
          </div>
        </section>

        <section id="research" className={styles.researchSection} tabIndex={-1}>
          <div className={styles.researchCanvas}>
            <div className={`${styles.researchCopy} ${styles.slideFromLeft}`}>
              <p className={styles.sectionKicker}>Fields of inquiry</p>
              <h2>Research that moves computing forward.</h2>
              <p>
                Explore a broad research environment spanning intelligent systems,
                secure infrastructure, connected devices, computing platforms, and
                human–computer interfaces.
              </p>
              <a
                href="https://www.ce.pdn.ac.lk/courses/postgraduate/"
                target="_blank"
                rel="noreferrer"
              >
                View every research area <ArrowRight aria-hidden="true" />
              </a>
            </div>

            <ul className={`${styles.researchList} ${styles.slideFromRight}`}>
              {researchAreas.map((area) => (
                <li key={area}>{area}</li>
              ))}
            </ul>
          </div>
        </section>

        <section id="student-journey" className={styles.studentJourneySection} tabIndex={-1}>
          <div className={styles.studentJourneyGrid}>
            <div className={`${styles.studentJourneyCopy} ${styles.slideFromRight}`}>
              <p className={styles.sectionKicker}>One connected student journey</p>
              <h2>Every milestone has a place.</h2>
              <ol>
                {studentJourneySteps.map(([title, description]) => (
                  <li key={title}>
                    <strong>{title}</strong>
                    <span>{description}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div
              className={`${styles.studentJourneyIllustration} ${styles.slideFromLeft}`}
              role="img"
              aria-label="Cutaway of a research building showing students discussing, building, and presenting their work"
            />
          </div>
        </section>

        <section className={styles.closingSection} aria-labelledby="closing-heading">
          <div>
            <p className={styles.sectionKicker}>Your research starts here</p>
            <h2 id="closing-heading">Ready to begin?</h2>
          </div>
          <div className={styles.closingActions}>
            <Link href="/apply" className={styles.primaryAction}>
              Start an application <ArrowRight aria-hidden="true" />
            </Link>
            <a
              href="https://cerps.pdn.ac.lk/research-programmes/"
              target="_blank"
              rel="noreferrer"
              className={styles.secondaryAction}
            >
              CERPS programme information
            </a>
          </div>
        </section>
      </main>

      <footer className={styles.siteFooter}>
        <BrandRibbons placement="footer" />
        <div className={styles.footerGrid}>
          <div className={styles.footerIdentity}>
            <Image src={logoImage} alt="University of Peradeniya" width={72} height={72} />
            <div>
              <strong>Postgraduate Student Management System</strong>
              <p>Department of Computer Engineering</p>
              <p>Faculty of Engineering, University of Peradeniya</p>
            </div>
          </div>

          <div className={styles.footerColumn}>
            <h2>Explore</h2>
            <a href="https://www.ce.pdn.ac.lk/courses/postgraduate/">Research programmes</a>
            <a href="https://www.ce.pdn.ac.lk/courses/postgraduate/">Research areas</a>
            <Link href="/apply">Apply online</Link>
            <Link href="/login">Staff and student sign in</Link>
            <Link href="/help">Help Center</Link>
          </div>

          <div className={styles.footerColumn}>
            <h2>University links</h2>
            <a href="https://www.ce.pdn.ac.lk/" target="_blank" rel="noreferrer">
              Department of Computer Engineering
            </a>
            <a href="https://eng.pdn.ac.lk/" target="_blank" rel="noreferrer">
              Faculty of Engineering
            </a>
            <a href="https://cerps.pdn.ac.lk/" target="_blank" rel="noreferrer">
              CERPS
            </a>
          </div>

          <address id="contact" className={styles.footerContact}>
            <h2>Contact</h2>
            <p>
              <MapPin aria-hidden="true" />
              <span>Peradeniya 20400, Sri Lanka</span>
            </p>
            <a href="mailto:headce@eng.pdn.ac.lk">
              <Mail aria-hidden="true" />
              headce@eng.pdn.ac.lk
            </a>
            <a href="tel:+94812393470">
              <Phone aria-hidden="true" />
              +94 81 239 3470
            </a>
          </address>
        </div>

        <div className={styles.footerBase}>
          <p>© 2026 University of Peradeniya. All rights reserved.</p>
          <BackToTop className={styles.footerTopControl} />
        </div>
      </footer>
    </div>
  );
}
