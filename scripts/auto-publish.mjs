import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SCHEDULE_PATH = path.join(ROOT, 'data', 'scheduled_posts.json');
const BLOG_PATH = path.join(ROOT, 'data', 'blog_posts.json');

const FB_WEBHOOK_URL = process.env.FB_WEBHOOK_URL || '';
const FB_PAGE_ID = process.env.FB_PAGE_ID || '1112305981972280';

function getTodayVN() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  const d = parts.find((p) => p.type === 'day').value;
  return { iso: `${y}-${m}-${d}`, display: `${d}/${m}/${y}` };
}

function readJson(filePath, fallback = []) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

async function publishFacebook(post) {
  if (!FB_WEBHOOK_URL) {
    console.warn(`[FB] Bỏ qua "${post.title}" vì chưa cài GitHub Secret FB_WEBHOOK_URL.`);
    return false;
  }
  const resp = await fetch(FB_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      page_id: FB_PAGE_ID,
      message: post.message,
      image_url: post.image_url || undefined,
      source: 'vela-github-actions',
    }),
  });
  if (!resp.ok) {
    throw new Error(`FB Webhook HTTP ${resp.status}: ${await resp.text()}`);
  }
  console.log(`[FB] Đã gửi thành công: ${post.title}`);
  return true;
}

function publishWebsite(post, blogPosts, todayDisplay) {
  const exists = blogPosts.some((p) => p.slug === post.slug);
  if (exists) {
    console.log(`[WEB] Bài "${post.slug}" đã tồn tại, bỏ qua.`);
    return false;
  }
  const newPost = {
    id: `b-${Date.now()}`,
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    content: post.content,
    image: post.image || './images/blog1.jpg',
    category: post.category || 'Bí Quyết Không Gian Sống',
    author: post.author || 'VELA Team',
    date: todayDisplay,
    readTime: post.readTime || '5 phút',
  };
  blogPosts.unshift(newPost);
  console.log(`[WEB] Đã xuất bản lên blog_posts.json: ${post.title}`);
  return true;
}

async function main() {
  const today = getTodayVN();
  console.log(`Chạy VELA Auto-Publisher cho ngày ${today.iso} (giờ Việt Nam)`);

  const scheduled = readJson(SCHEDULE_PATH, []);
  const blogPosts = readJson(BLOG_PATH, []);
  let blogChanged = false;
  let scheduleChanged = false;

  for (const post of scheduled) {
    if (post.status === 'published') continue;
    if (post.date > today.iso) continue; // Chưa đến ngày đăng

    if (post.channel === 'website') {
      const updated = publishWebsite(post, blogPosts, today.display);
      if (updated) {
        blogChanged = true;
        post.status = 'published';
        post.publishedAt = new Date().toISOString();
        scheduleChanged = true;
      }
    } else if (post.channel === 'fanpage') {
      try {
        const ok = await publishFacebook(post);
        if (ok) {
          post.status = 'published';
          post.publishedAt = new Date().toISOString();
          scheduleChanged = true;
        }
      } catch (err) {
        console.error(`[FB] Lỗi đăng bài "${post.title}":`, err.message);
      }
    }
  }

  if (blogChanged) {
    fs.writeFileSync(BLOG_PATH, JSON.stringify(blogPosts, null, 2), 'utf8');
  }
  if (scheduleChanged) {
    fs.writeFileSync(SCHEDULE_PATH, JSON.stringify(scheduled, null, 2), 'utf8');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
