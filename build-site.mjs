import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const styles = { blog: null, journal: 'journal.css', archive: 'themes/archive.css', folio: 'themes/folio.css', studio: 'themes/studio.css', type: 'themes/type.css', terminal: 'themes/terminal.css' };
// posts/ 下的文章在各站重复，是 Google 判「重复网页」的原因。blog 是这批内容的归属站，变体站不再继承。
const keepSharedPosts = {
  journal: [], archive: [], folio: [], studio: [], terminal: [], type: [],
};
const mainDomain = 'blog.goodbooks.cc'; // 撤下的文章在 blog 仍有正式版本

const site = process.argv[2];
if (!Object.hasOwn(styles, site)) throw new Error(`Unknown site: ${site}`);
const domain = `${site}.goodbooks.cc`;
const output = resolve(`dist-${site}`);
const contentDirectory = join('content', site);
const sharedSlugs = readdirSync('posts').filter(name => name.endsWith('.html')).map(name => name.slice(0, -5));
const keptShared = keepSharedPosts[site] ?? sharedSlugs;
const removedShared = sharedSlugs.filter(slug => !keptShared.includes(slug));
rmSync(output, { recursive: true, force: true });
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

mkdirSync(join(output, 'posts'), { recursive: true });
for (const name of ['index.html', 'sitemap.xml', 'googled0ff232d179376b7.html']) if (existsSync(name)) cpSync(name, join(output, name));
for (const name of readdirSync('posts').filter(name => name.endsWith('.html'))) {
  if (!keptShared.includes(name.slice(0, -5))) continue;
  cpSync(join('posts', name), join(output, 'posts', name));
}
writeFileSync(join(output, 'style.css'), readFileSync('style.css', 'utf8') + (styles[site] ? `\n${readFileSync(styles[site], 'utf8')}` : ''));
let index = readFileSync(join(output, 'index.html'), 'utf8').replaceAll('https://blog.goodbooks.cc/', `https://${domain}/`);
let sitemap = readFileSync(join(output, 'sitemap.xml'), 'utf8').replaceAll('https://blog.goodbooks.cc/', `https://${domain}/`);
sitemap = sitemap.replace(/(<loc>https:\/\/[^<]+\/posts\/[^<]+)\.html(<\/loc>)/g, '$1$2');
if (removedShared.length) {
  index = index.replace(/[ \t]*<a class="article-card"[\s\S]*?<\/a>\n?/g, block => {
    const match = block.match(/href="posts\/([^"]+?)(?:\.html)?"/);
    return match && removedShared.includes(match[1]) ? '' : block;
  });
  sitemap = sitemap.replace(/[ \t]*<url>[\s\S]*?<\/url>\n?/g, block => {
    const match = block.match(/<loc>[^<]*\/posts\/([^<]+?)(?:\.html)?<\/loc>/);
    return match && removedShared.includes(match[1]) ? '' : block;
  });
}

for (const name of readdirSync(join(output, 'posts')).filter(name => name.endsWith('.html'))) {
  const path = join(output, 'posts', name);
  let article = readFileSync(path, 'utf8')
    .replaceAll('https://blog.goodbooks.cc/', `https://${domain}/`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="https://${domain}/posts/${name.slice(0, -5)}">`);
  for (const slug of removedShared) {
    article = article.replaceAll(`href="${slug}.html"`, `href="https://${mainDomain}/posts/${slug}"`);
  }
  writeFileSync(path, article);
}
const template = readFileSync(join('posts', 'how-ai-engines-choose.html'), 'utf8')
  .replaceAll('https://blog.goodbooks.cc/', `https://${domain}/`);
const month = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' });

if (existsSync(contentDirectory)) {
  for (const name of readdirSync(contentDirectory).filter(name => name.endsWith('.json')).sort()) {
    const article = JSON.parse(readFileSync(join(contentDirectory, name), 'utf8'));
    const slug = name.slice(0, -5);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`Invalid slug: ${slug}`);
    if (!article.title || !article.description || !article.summary || !article.category || !article.bodyHtml || !/^\d{4}-\d{2}-\d{2}$/.test(article.date)) throw new Error(`Incomplete article: ${join(contentDirectory, name)}`);
    const published = new Date(`${article.date}T00:00:00Z`);
    if (Number.isNaN(published.getTime()) || published.toISOString().slice(0, 10) !== article.date) throw new Error(`Invalid date: ${article.date}`);
    const displayDate = `${month.format(published)} ${published.getUTCFullYear()}`;
    const url = `https://${domain}/posts/${slug}`;
    const title = escapeHtml(article.title);
    const category = escapeHtml(article.category);
    const articleWrap = `<div class="article-wrap">\n  <a class="back" href="../index.html">All Articles</a>\n  <div class="article-header">\n    <span class="tag">${category}</span>\n    <h1>${title}</h1>\n    <div class="meta">${displayDate}</div>\n  </div>\n  <div class="article-body">\n${article.bodyHtml}\n  </div>\n</div>\n\n`;
    const page = template.replace(/<title>[\s\S]*?<\/title>/, `<title>${title} | Goodbooks</title>`)
      .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${escapeHtml(article.description)}">`)
      .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`)
      .replace(/<div class="article-wrap">[\s\S]*?(?=<footer>)/, articleWrap);
    if (!page.includes(`<link rel="canonical" href="${url}">`)) throw new Error(`Template failed: ${site}`);
    writeFileSync(join(output, 'posts', `${slug}.html`), page);
    const card = `<a class="article-card" href="posts/${slug}">\n      <div class="meta"><span class="tag">${category}</span><span>${displayDate}</span></div>\n      <h2>${title}</h2>\n      <p>${escapeHtml(article.summary)}</p>\n    </a>\n\n    `;
    if (!index.includes(`href="posts/${slug}.html"`) && !index.includes(`href="posts/${slug}"`)) index = index.replace(/(<div class="article-list">\s*)/, `$1${card}`);
    if (!sitemap.includes(url)) sitemap = sitemap.replace('</urlset>', `  <url><loc>${url}</loc><lastmod>${article.date}</lastmod></url>\n</urlset>`);
  }
}
index = index.replace(/(href="posts\/[^"/]+)\.html(")/g, '$1$2');
writeFileSync(join(output, 'index.html'), index);
writeFileSync(join(output, 'sitemap.xml'), sitemap);
if (removedShared.length) {
  writeFileSync(join(output, '_redirects'), removedShared.map(slug => `/posts/${slug} https://${mainDomain}/posts/${slug} 301\n/posts/${slug}.html https://${mainDomain}/posts/${slug} 301`).join('\n') + '\n');
}
writeFileSync(join(output, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: https://${domain}/sitemap.xml\n`);
console.log(`Built ${domain} in ${output}`);
