"""Validate the storefront before it can replace a live release."""
from pathlib import Path
from html.parser import HTMLParser
from collections import Counter
import sys
import xml.etree.ElementTree as ET


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = ''
        self.in_title = False
        self.links = []
        self.description = ''
        self.noindex = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'title':
            self.in_title = True
        elif tag == 'link' and a.get('rel') == 'canonical':
            self.links.append(a.get('href'))
        elif tag == 'meta':
            if a.get('name') == 'description':
                self.description = a.get('content', '')
            if a.get('name') == 'robots' and 'noindex' in a.get('content', '').lower():
                self.noindex = True

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


root = Path(sys.argv[1])
site = 'https://tuxar.co.uk/'
urls = [e.text for e in ET.parse(root / 'sitemap.xml').iterfind('.//{*}loc')]
if not urls or any(not url or not url.startswith(site) for url in urls):
    sys.exit('Invalid production sitemap')
if site + 'sitemap.xml' not in (root / 'robots.txt').read_text():
    sys.exit('Missing sitemap in robots.txt')
errors = []
titles, descriptions = Counter(), Counter()
files = list(root.glob('prerender-home/*.html')) + list(root.glob('prerender-pages/**/index.html'))
for file in files:
    home = file.parent.name == 'prerender-home'
    path = file.stem if home else file.parent.relative_to(root / 'prerender-pages').as_posix()
    if not home and site + path not in urls:
        continue
    page = Page()
    page.feed(file.read_text(encoding='utf8'))
    if not page.title.strip() or not page.description.strip() or page.noindex or page.links != [site + path]:
        errors.append(path)
    titles[page.title] += 1
    descriptions[page.description] += 1
print(len(urls), 'sitemap entries,', sum(titles.values()), 'pages checked')
for name, counts in [('title', titles), ('description', descriptions)]:
    print(name, 'duplicate groups:', sum(n > 1 for n in counts.values()))
if errors or sum(titles.values()) < 5 or sum(titles.values()) != len(urls):
    sys.exit('Check public metadata for ' + str(errors[:12]))
