import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import AboutPage from "./AboutPage";
import DrumkitClonePluginPage from "./DrumkitClonePluginPage";
import DrumkitCloneDownloadPage from "./DrumkitCloneDownloadPage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";
import PricingPage from "./PricingPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/about/": AboutPage,
  "/drumkit-clone-plugin/": DrumkitClonePluginPage,
  "/drumkit-clone-download/": DrumkitCloneDownloadPage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
  "/pricing/": PricingPage,
};

