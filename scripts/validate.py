"""Zero-dependency structural and staging-safety checks for the static preview."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
import sys
import json

SITE = Path(__file__).resolve().parents[1] / "public"

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.id_refs = []
        self.files = []
        self.robots_noindex = False

    def handle_starttag(self, tag, attr_list):
        attrs = dict(attr_list)
        if "id" in attrs:
            if attrs["id"] in self.ids:
                raise ValueError(f"Duplicate HTML ID: {attrs['id']}")
            self.ids.add(attrs["id"])
        if tag == "meta" and attrs.get("name") == "robots":
            self.robots_noindex = "noindex" in attrs.get("content", "")
        for key in ("href", "src"):
            value = attrs.get(key, "")
            if not value:
                continue
            if value.startswith("#"):
                self.id_refs.append(value[1:])
            elif value.startswith(("http:", "https:", "mailto:", "tel:", "data:", "javascript:")):
                continue
            else:
                path = urlsplit(value).path.strip("/")
                if path:
                    self.files.append(path)

page = PageParser()
page.feed((SITE / "index.html").read_text(encoding="utf-8"))
problems = []
# Public contact details must stay consistent across the masjid, madrasah
# and admission enquiry pages (including structured data and call links).
CONTACT_EMAIL = "attowfiiqmasjid@hotmail.com"
CONTACT_PHONE = "07908 009580"
CONTACT_TEL = "tel:+447908009580"
for contact_page in ["index.html", "contact/index.html", "madrasah/index.html", "madrasah/apply/index.html"]:
    page_text = (SITE / contact_page).read_text(encoding="utf-8")
    if CONTACT_TEL not in page_text or CONTACT_PHONE not in page_text:
        problems.append("Outdated or missing telephone on " + contact_page)
    if CONTACT_EMAIL not in page_text:
        problems.append("Missing current masjid email on " + contact_page)
    if "info@attowfiiqmasjid.org" in page_text or "01204 775864" in page_text or "tel:+441204775864" in page_text:
        problems.append("Legacy contact information remains on " + contact_page)
for ref in page.id_refs:
    if ref and ref not in page.ids:
        problems.append(f"Broken hash link #{ref}")
for ref in page.files:
    target = SITE / ref
    if not (target.is_file() or (target.is_dir() and (target / "index.html").is_file())):
        problems.append(f"Missing referenced file: {ref}")
# Contact enquiries must open a first-party web form, not a visitor's email client.
contact_file = SITE / "contact" / "index.html"
if not contact_file.is_file():
    problems.append("Public masjid contact page missing")
else:
    contact_page = PageParser()
    contact_html = contact_file.read_text(encoding="utf-8")
    contact_page.feed(contact_html)
    for required in ['id="contactEnquiryForm"', 'id="enquiryTopic"', 'name="privacy_confirmed"',
                     'id="contactStatus"', 'id="enquirySuccess"']:
        if required not in contact_html:
            problems.append("Masjid contact form element missing: "+required)
    for asset in contact_page.files:
        target = SITE / asset
        if not (target.is_file() or (target.is_dir() and (target / "index.html").is_file())):
            problems.append("Missing contact asset: "+asset)
    if 'api/public/masjid-enquiries' not in (SITE / 'contact' / 'contact.js').read_text(encoding='utf-8'):
        problems.append("Masjid contact form must send to secure portal inbox")
home_html = (SITE / "index.html").read_text(encoding="utf-8")
for topic in ('nikah','counselling','funeral','sheikh','volunteering'):
    if f'/contact/?topic={topic}' not in home_html:
        problems.append("Service enquiry must route through contact page: "+topic)
if 'mailto:' in home_html:
    problems.append("Masjid homepage still opens an email app from an enquiry link")

if page.robots_noindex:
    problems.append("Public Masjid homepage must allow search indexing")
if '<link rel="canonical" href="https://attowfiqmasjid.org/">' not in (SITE / "index.html").read_text(encoding="utf-8"):
    problems.append("Masjid canonical URL missing")
# The separate public Madrasah site is served by the same static-assets Worker,
# while pupil/admission data remains on the existing separate secure portal.
madrasah_path = SITE / "madrasah" / "index.html"
if not madrasah_path.is_file():
    problems.append("Public Madrasah website missing")
else:
    madrasah_html = madrasah_path.read_text(encoding="utf-8")
    madrasah_page = PageParser()
    madrasah_page.feed(madrasah_html)
    for ref in madrasah_page.id_refs:
        if ref and ref not in madrasah_page.ids:
            problems.append("Broken Madrasah anchor: #"+ref)
    for ref in madrasah_page.files:
        target = SITE / ref
        if not (target.is_file() or (target.is_dir() and (target / "index.html").is_file())):
            problems.append("Missing Madrasah asset or page: "+ref)
    for expected in ["24 Punch Street", "BL3 5BJ", "07908 009580",
                     "attowfiiqmasjid@hotmail.com", "portal.attowfiqmasjid.org",
                     'id="learning"', 'id="admissions"', 'id="families"']:
        if expected not in madrasah_html:
            problems.append("Public Madrasah detail missing: "+expected)
    if madrasah_page.robots_noindex:
        problems.append("Public Madrasah homepage must allow search indexing")
    if '<link rel="canonical" href="https://madrasah.attowfiqmasjid.org/">' not in madrasah_html:
        problems.append("Madrasah canonical URL missing")
    if "student registration form" in madrasah_html.lower():
        problems.append("Staff-only admissions must not be presented as a public submission form")
    if "Temperance Street" not in madrasah_html:
        problems.append("New building and current venue distinction missing")
if "https://madrasah.attowfiqmasjid.org/" not in (SITE / "index.html").read_text(encoding="utf-8"):
    problems.append("Masjid website does not link to the public Madrasah domain")
if "https://madrasah.attowfiqmasjid.org/" not in (SITE / "madrasah" / "index.html").read_text(encoding="utf-8"):
    problems.append("New Madrasah domain is missing from the public site")
# An admission link must be visible without scrolling and remain reachable on mobile.
if "nav-apply" not in madrasah_html or "hero-apply" not in madrasah_html:
    problems.append("Madrasah public homepage missing visible header / hero Apply for Admission buttons")
if "mobile-admissions-bar" not in madrasah_html:
    problems.append("Madrasah homepage missing persistent mobile admissions shortcut")
admissions_target='https://madrasah.attowfiqmasjid.org/apply/'
if madrasah_html.count(admissions_target)<4:
    problems.append("Madrasah admission calls-to-action must point to official online application")
if "Explore admissions" in madrasah_html:
    problems.append("Ambiguous explore-admissions CTA remains on homepage")

if "madrasah.attowfiqmasjid.org" not in (SITE.parent / "src" / "worker.mjs").read_text(encoding="utf-8"):
    problems.append("Cloudflare hostname dispatch missing")
if not (SITE / "madrasah" / "apply" / "index.html").is_file():
    problems.append("Parent-facing public admissions form missing")
for admissions_asset in ["madrasah/application.css", "madrasah/application.js"]:
    if not (SITE / admissions_asset).is_file():
        problems.append("Admissions asset missing: "+admissions_asset)
# The applicant-facing wizard must have four distinct steps and a final review.
admissions_page = (SITE / "madrasah" / "apply" / "index.html").read_text(encoding="utf-8")
application = PageParser()
application.feed(admissions_page)
for step in range(4):
    if f'data-panel="{step}"' not in admissions_page or f'data-goto-step="{step}"' not in admissions_page:
        problems.append("Four-step admission wizard missing step "+str(step+1))
for expected in ['id="madrasahAdmissionForm"', 'id="applicationReview"', 'id="submitAdmission"',
                 'id="nextStep"', 'id="backStep"', 'id="admissionAvailability"',
                 'name="guardian_email"', 'name="consent_first_aid"',
                 'name="consent_photos"', 'name="parent_confirmed"', 'id="previousInstitute"']:
    if expected not in admissions_page:
        problems.append("Online admission wizard missing required element: "+expected)
if "portal.attowfiqmasjid.org/api/public/admissions" not in (SITE / "madrasah" / "application.js").read_text(encoding="utf-8"):
    problems.append("Public admissions must submit to existing portal API")
if not application.robots_noindex:
    problems.append("Student application page must remain excluded from indexing")
for ref in application.files:
    target = SITE / ref
    if not (target.is_file() or (target.is_dir() and (target / "index.html").is_file())):
        problems.append("Missing wizard asset: "+ref)

for madrasah_asset in ["madrasah/styles.css", "madrasah/site.js", "madrasah/assets/madrasah-logo.png"]:
    if not (SITE / madrasah_asset).is_file():
        problems.append("Madrasah static asset missing: "+madrasah_asset)

if "connect-src 'self' https://portal.attowfiqmasjid.org" not in (SITE / "_headers").read_text():
    problems.append("Madrasah public application fetch would be blocked by Content Security Policy")
headers_text = (SITE / "_headers").read_text(encoding="utf-8")
if "X-Robots-Tag: noindex" not in headers_text:
    problems.append("Student admission form noindex header missing")
if "/*\n  X-Content-Type-Options:" not in headers_text:
    problems.append("Site-wide security headers missing")
global_headers = headers_text.split("\n\n",1)[0]
if "\n  X-Robots-Tag: noindex" in global_headers:
    problems.append("Public websites must not use a site-wide noindex header")
for host,robots_path,sitemap_path in [
    ("attowfiqmasjid.org",SITE/"robots.txt",SITE/"sitemap.xml"),
    ("madrasah.attowfiqmasjid.org",SITE/"madrasah"/"robots.txt",SITE/"madrasah"/"sitemap.xml")
]:
    robots = robots_path.read_text(encoding="utf-8")
    sitemap = sitemap_path.read_text(encoding="utf-8")
    if "Disallow: /\n" in robots:
        problems.append(host+" still blocks all crawlers")
    if "Sitemap: https://"+host+"/sitemap.xml" not in robots:
        problems.append(host+" robots file must advertise its sitemap")
    if "<loc>https://"+host+"/</loc>" not in sitemap:
        problems.append(host+" sitemap missing canonical homepage")
    if "portal.attowfiqmasjid.org" in sitemap or "/apply/" in sitemap:
        problems.append(host+" sitemap must not include private portal or admission forms")
if "Response.redirect(\"https://madrasah.attowfiqmasjid.org\"" not in (SITE.parent/"src"/"worker.mjs").read_text():
    problems.append("Duplicate Madrasah pages need canonical hostname redirect")
html = (SITE / "index.html").read_text(encoding="utf-8")
if "WEBSITE CONCEPT PREVIEW" in html:
    problems.append("Concept-preview banner must be removed")
# Homepage has been intentionally streamlined to the core masjid journey.
# Avoid dead section links, obsolete scripts and resurfacing of the four
# removed screenshot sections while preserving prayer, services and appeals.
for removed in (
    'class="masjid-gallery-section"', 'id="masjidGalleryDialog"',
    'class="programmes-section', 'id="whatson"',
    'class="verse-section"', 'class="closing-section"',
    'href="#gallery"', 'href="#whatson"',
    'src="gallery.js"', 'src="community.js"',
    'href="gallery.css"', 'href="community.css"',
    'id="modalBackdrop"',
):
    if removed in html:
        problems.append("Removed homepage feature was reintroduced: " + removed)
for required in ('id="home"', 'id="prayer-times"', 'id="videos"',
                 'id="services"', 'id="visit"', 'id="give"',
                 'class="new-masjid-donate-cta"', 'class="site-footer"',
                 'class="footer-back-top"'):
    if required not in html:
        problems.append("Essential masjid content missing after cleanup: " + required)
script = (SITE / "script.js").read_text(encoding="utf-8")
for obsolete in ('alertsAction', 'data-event', 'modalBackdrop',
                 "'gallery'", "'whatson'"):
    if obsolete in script:
        problems.append("Dead homepage script handler remains: " + obsolete)
for obsolete_asset in ("gallery.js", "gallery.css", "community.js", "community.css"):
    if (SITE / obsolete_asset).exists():
        problems.append("Removed homepage asset still in published bundle: " + obsolete_asset)

# The real prayer hall photo is populated independently of the removed Gallery.
# Preserve both the approved-photo API loader and the original image treatment.
if 'src="hero-photo.js" defer' not in html:
    problems.append("Approved prayer-hall hero photo loader missing")
if not (SITE / "hero-photo.js").is_file():
    problems.append("Independent hero photo JavaScript is missing")
else:
    photo_loader = (SITE / "hero-photo.js").read_text(encoding="utf-8")
    if "/api/public/gallery" not in photo_loader or "hero--real-photo" not in photo_loader:
        problems.append("Hero loader does not restore the published masjid prayer-hall photograph")
    if "masjidGallery" in photo_loader:
        problems.append("Hero loader must not require the removed Gallery section")
site_styles = (SITE / "styles.css").read_text(encoding="utf-8")
if ".hero.hero--real-photo .hero-photography" not in site_styles:
    problems.append("Real mosque hero photograph styling is missing")

if "https://masjidbox.com/prayer-times/masjid-at-towfiiq" not in html or 'id="prayerDockToggle"' not in html or 'id="prayerDockRows"' not in html:
    problems.append("Native At-Towfiiq prayer dock missing")
if 'id="masjidVideosGrid"' not in html or 'id="masjidVideoDialog"' not in html or 'id="videos"' not in html:
    problems.append("Native published-video gallery is missing")
if 'id="prayer-times"' not in html:
    problems.append("Prayer times navigation anchor missing")
for service_id in ["services","service-nikah","service-counselling","service-funeral","service-sheikhs"]:
    if f'id="{service_id}"' not in html:
        problems.append(f"Masjid service anchor missing: {service_id}")
if 'class="nav-services"' not in html or 'class="mobile-services"' not in html:
    problems.append("Desktop/mobile Services dropdown missing")
if not (SITE / "services.css").is_file():
    problems.append("Services stylesheet missing")
if 'class="welcome-section' in html or 'class="services-section' in html:
    problems.append("Old community sections still present")

if 'id="give"' not in html or 'class="new-masjid-donate-cta"' not in html:
    problems.append("New masjid project and SumUp donation action missing")
if 'href="https://pay.sumup.com/r/s/Q6ZLJJLY"' not in html:
    problems.append("Official SumUp project donation URL missing or changed")
for old_bank_feature in ('id="copyBankDetails"', 'data-copy-bank=', 'id="bankCopyStatus"',
                         'src="project.js"', 'DONATE BY BANK TRANSFER',
                         'Copy all bank details', '72268922', '40-12-25'):
    if old_bank_feature in html:
        problems.append("Obsolete bank transfer UI must not remain: " + old_bank_feature)
if 'target="_blank" rel="noopener noreferrer" aria-label="Donate to the new masjid project through SumUp (opens in a new tab)"' not in html:
    problems.append("SumUp card payment link must open safely and describe external checkout")
if 'We do not collect or store your card details on this website.' not in html:
    problems.append("Payment handoff must explain card details are handled by SumUp")
if "Continue to giving preview" in html or "id=\"donateAction\"" in html:
    problems.append("Obsolete donation preview must be removed")
if 'src="assets/new-masjid-temperance-street.webp"' not in html:
    problems.append("Authentic new building photograph missing")
for project_asset in ["project.css", "assets/new-masjid-temperance-street.webp"]:
    if not (SITE / project_asset).is_file():
        problems.append("New masjid project asset missing: "+project_asset)

for asset in ["videos.css","videos.js"]:
    if not (SITE / asset).is_file():
        problems.append("Website video asset missing: "+asset)
# Ensure external MasjidBox link remains available even if an iframe is blocked.
if html.count('href="https://masjidbox.com/prayer-times/masjid-at-towfiiq"') < 1:
    problems.append("Fallback link to At-Towfiiq MasjidBox missing")
if 'id="masjidboxTimetable"' in html or 'src="https://masjidbox.com' in html:
    problems.append("MasjidBox iframe must not appear in native prayer interface")
if not (SITE / "prayer-live.js").is_file():
    problems.append("Native prayer UI JavaScript missing")
if 'prayer-times.js' in html or 'api.aladhan.com' in html:
    problems.append("Legacy calculated timetable still loaded")
# Cloudflare Workers Builds must target this *existing* Worker, not create a Pages project.
wrangler_path = SITE.parent / "wrangler.jsonc"
if not wrangler_path.is_file():
    problems.append("Cloudflare Workers configuration missing: wrangler.jsonc")
else:
    try:
        wrangler = json.loads(wrangler_path.read_text(encoding="utf-8"))
        if wrangler.get("name") != "masjid-at-towfiq-website":
            problems.append("Wrangler name does not match the existing Cloudflare Worker")
        if wrangler.get("assets", {}).get("directory", "").rstrip("/") not in ("./public", "public"):
            problems.append("Wrangler static asset directory must be ./public")
        if wrangler.get("main") != "./src/worker.mjs":
            problems.append("Prayer feed Worker entrypoint missing")
        if wrangler.get("assets", {}).get("binding") != "ASSETS":
            problems.append("Cloudflare ASSETS binding missing")
        if wrangler.get("assets", {}).get("run_worker_first") is not True:
            problems.append("All-requests Worker routing must be enabled to dispatch the Madrasah hostname")
        if "routes" in wrangler or "route" in wrangler:
            problems.append("Routes should remain managed in the Cloudflare dashboard")
        if wrangler.get("workers_dev") is not False:
            problems.append("workers_dev should remain false for dashboard-managed routes")
    except (ValueError, TypeError, AttributeError) as exc:
        problems.append(f"Invalid Wrangler configuration: {exc}")

# Local search metadata must match what the visitor sees and the published venue.
import re
import hashlib
import base64

canonical_local_pages = [
    ("masjid", SITE / "index.html", "https://attowfiqmasjid.org/", "Mosque", "Masjid At-Towfiq"),
    ("madrasah", SITE / "madrasah" / "index.html", "https://madrasah.attowfiqmasjid.org/", "EducationalOrganization", "Madrasah At-Towfiq")
]
local_headers = (SITE / "_headers").read_text(encoding="utf-8")
for short_name, html_path, url, entity_type, entity_name in canonical_local_pages:
    content = html_path.read_text(encoding="utf-8")
    matches = re.findall(r'<script type="application/ld\+json">([\s\S]*?)</script>', content)
    if len(matches) != 1:
        problems.append(f"{short_name} must have exactly one JSON-LD data block")
        continue
    script_content = matches[0]
    try:
        entity = json.loads(script_content)
        graph = entity.get("@graph", [])
        entities = [item for item in graph if item.get("@type") == entity_type]
        if len(entities) != 1:
            problems.append(f"{short_name} must contain exactly one {entity_type} entity")
            continue
        location = entities[0]
        if location.get("name") != entity_name or location.get("url") != url:
            problems.append(f"{short_name} structured name or URL differs from public page")
        address = location.get("address", {})
        if (address.get("streetAddress"), address.get("addressLocality"),
                address.get("postalCode"), address.get("addressCountry")) != (
                "24 Punch Street", "Bolton", "BL3 5BJ", "GB"):
            problems.append(f"{short_name} structured location must be the current Punch Street venue")
        if (location.get("telephone"), location.get("email")) != (
                "+44 7908 009580", "attowfiiqmasjid@hotmail.com"):
            problems.append(f"{short_name} structured contact details must match public site")
        if any(k in location for k in ("openingHours", "openingHoursSpecification", "aggregateRating", "review", "geo")):
            problems.append(f"{short_name} schema must not invent hours, ratings or coordinates")
        if not any(item.get("@type") == "WebPage" and item.get("url") == url for item in graph):
            problems.append(f"{short_name} schema missing canonical WebPage")
        if not any(item.get("@type") == "WebSite" and item.get("url") == url for item in graph):
            problems.append(f"{short_name} schema missing canonical WebSite")
        digest = base64.b64encode(hashlib.sha256(script_content.encode("utf-8")).digest()).decode("ascii")
        if "'sha256-" + digest + "'" not in local_headers:
            problems.append(f"{short_name} JSON-LD SHA-256 is absent from Content Security Policy")
    except (ValueError, TypeError, AttributeError) as exc:
        problems.append(f"Invalid {short_name} structured data: {exc}")
    if "Bolton" not in content or "24 Punch Street" not in content:
        problems.append(f"{short_name} current address must also be visible to visitors")
    if url not in content:
        problems.append(f"{short_name} canonical public domain is missing")
if "script-src 'self' 'unsafe-inline'" in local_headers:
    problems.append("SEO markup must not weaken the script Content Security Policy")

if problems:
    print("FAILED:\n" + "\n".join(f" - {p}" for p in problems))
    sys.exit(1)
print(f"PASS: {len(page.ids)} IDs, {len(page.id_refs)} anchors, {len(page.files)} local assets; public SEO and protected admission checks passed.")
