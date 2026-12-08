import MarketingNav from '@/components/layout/MarketingNav';
import Footer from '@/components/layout/Footer';
import Hero from '@/components/marketing/Hero';
import DownloaderSection from '@/components/marketing/DownloaderSection';
import HowItWorks from '@/components/marketing/HowItWorks';
import WhyChooseUs from '@/components/marketing/WhyChooseUs';
import FeatureShowcase from '@/components/marketing/FeatureShowcase';
import ExampleOutput from '@/components/marketing/ExampleOutput';
import PricingTeaser from '@/components/marketing/PricingTeaser';
import FinalCta from '@/components/marketing/FinalCta';
import LatestPosts from '@/components/marketing/LatestPosts';

// Shows the newest blog posts, so refresh the page every few minutes instead of freezing it at build time.
export const revalidate = 300;

export default function Home() {
  return (
    <>
      <MarketingNav />
      <main>
        <Hero />
        <DownloaderSection />
        <HowItWorks />
        <WhyChooseUs />
        <FeatureShowcase />
        <ExampleOutput />
        <PricingTeaser />
        <LatestPosts />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
