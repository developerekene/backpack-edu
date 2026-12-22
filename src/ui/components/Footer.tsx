import React from "react";
import { Link } from "react-router-dom";

const Footer: React.FC = () => {
  return (
    <footer className="pt-12 pb-6 border-t border-slate-200 dark:border-slate-700 font-body">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 mb-10 text-xs">
        <div className="space-y-3">
          <h3 className="text-base font-bold font-heading text-slate-900 dark:text-white">
            Backpack Inc.
          </h3>
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            Empowering educational organisations, educators, and students across Africa through accessible, borderless digital learning.
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            17 Okokifor Street, off Okominor street, Niger cat., Ekpan, Warri, Delta State, Nigeria.
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="font-bold font-heading text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
            Platform
          </h4>
          <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
            <li><Link to="/explore" className="hover:text-[#0078d4]">Explore Courses</Link></li>
            <li><Link to="/journal" className="hover:text-[#0078d4]">Backpack Journal</Link></li>
            <li><Link to="/polls" className="hover:text-[#0078d4]">Backpack Polls</Link></li>
            <li><Link to="/events" className="hover:text-[#0078d4]">Live Events</Link></li>
            <li><Link to="/onboard" className="hover:text-[#0078d4]">Register Institution</Link></li>
          </ul>
        </div>

        <div className="space-y-2">
          <h4 className="font-bold font-heading text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
            Company &amp; Legal
          </h4>
          <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
            <li><Link to="/about-us" className="hover:text-[#0078d4]">About Us</Link></li>
            <li><Link to="/contact" className="hover:text-[#0078d4]">Contact Us</Link></li>
            <li><Link to="/privacy" className="hover:text-[#0078d4]">Privacy Policy</Link></li>
            <li><Link to="/terms" className="hover:text-[#0078d4]">Terms of Service</Link></li>
          </ul>
        </div>

        <div className="space-y-2">
          <h4 className="font-bold font-heading text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
            Support &amp; Editorial
          </h4>
          <p className="text-slate-600 dark:text-slate-400">
            Questions, institutional onboarding, or privacy enquiries?
          </p>
          <a href="mailto:hello@backpack-edu.com" className="text-[#0078d4] font-medium hover:underline block">
            hello@backpack-edu.com
          </a>
          <Link to="/contact" className="text-[#0078d4] font-medium hover:underline block">
            Submit an enquiry form →
          </Link>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Mon – Fri, 8:00 AM – 6:00 PM WAT
          </p>
        </div>
      </div>

      <div className="pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 text-center sm:text-left">
        <p>© {new Date().getFullYear()} Backpack Inc. All rights reserved.</p>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <Link to="/about-us" className="hover:text-[#0078d4]">About Us</Link>
          <Link to="/contact" className="hover:text-[#0078d4]">Contact</Link>
          <Link to="/privacy" className="hover:text-[#0078d4]">Privacy Policy</Link>
          <Link to="/terms" className="hover:text-[#0078d4]">Terms of Service</Link>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
