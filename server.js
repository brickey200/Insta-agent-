require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const TOKEN = process.env.IG_ACCESS_TOKEN;
const IG_USER_ID = process.env.IG_USER_ID;
const GRAPH = 'https://graph.facebook.com/v21.0';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

async function graphGet(pathName, params = {}) {
  const res = await axios.get(`${GRAPH}/${pathName}`, {
    params: { ...params, access_token: TOKEN }
  });
  return res.data;
}

async function graphPost(pathName, body = {}) {
  const res = await axios.post(`${GRAPH}/${pathName}`, null, {
    params: { ...body, access_token: TOKEN }
  });
  return res.data;
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, configured: !!(TOKEN && IG_USER_ID) });
});

app.get('/api/stats', async (req, res) => {
  try {
    const data = await graphGet(IG_USER_ID, {
      fields: 'followers_count,media_count,username'
    });
    res.json({
      followers: data.followers_count || 0,
      posts: data.media_count || 0,
      username: data.username
    });
  } catch (e) {
    res.status(500).json({ error: e.response?.data || e.message });
  }
});

app.get('/api/posts', async (req, res) => {
  try {
    const data = await graphGet(`${IG_USER_ID}/media`, {
      fields: 'id,caption,media_type,media_url,permalink,timestamp,like_count,comments_count',
      limit: 25
    });
    res.json({ posts: data.data || [] });
  } catch (e) {
    res.status(500).json({ error: e.response?.data || e.message });
  }
});

app.post('/api/publish', async (req, res) => {
  try {
    const { mediaUrl, caption, type } = req.body;
    if (!mediaUrl) return res.status(400).json({ error: 'mediaUrl required' });

    const containerParams = { caption: caption || '' };
    if (type === 'REELS') {
      containerParams.media_type = 'REELS';
      containerParams.video_url = mediaUrl;
    } else if (type === 'STORY') {
      containerParams.media_type = 'STORIES';
      containerParams.image_url = mediaUrl;
    } else {
      containerParams.image_url = mediaUrl;
    }

    const container = await graphPost(`${IG_USER_ID}/media`, containerParams);
    const published = await graphPost(`${IG_USER_ID}/media_publish`, {
      creation_id: container.id
    });
    res.json({ ok: true, id: published.id });
  } catch (e) {
    res.status(500).json({ error: e.response?.data || e.message });
  }
});

app.get('/api/comments', async (req, res) => {
  try {
    const media = await graphGet(`${IG_USER_ID}/media`, {
      fields: 'id,caption,comments{id,text,username,timestamp}',
      limit: 10
    });
    const allComments = [];
    for (const m of media.data || []) {
      for (const c of m.comments?.data || []) {
        allComments.push({
          id: c.id, text: c.text, username: c.username,
          postCaption: (m.caption || '').slice(0, 60)
        });
      }
    }
    res.json({ comments: allComments });
  } catch (e) {
    res.status(500).json({ error: e.response?.data || e.message });
  }
});

app.post('/api/comments/reply', async (req, res) => {
  try {
    const { commentId, message } = req.body;
    const reply = await graphPost(`${commentId}/replies`, { message });
    res.json({ ok: true, id: reply.id });
  } catch (e) {
    res.status(500).json({ error: e.response?.data || e.message });
  }
});

app.get('/api/insights', async (req, res) => {
  try {
    const data = await graphGet(`${IG_USER_ID}/insights`, {
      metric: 'reach,impressions,profile_views,website_clicks',
      period: 'day'
    });
    const out = {};
    for (const item of data.data || []) {
      out[item.name] = item.values?.[0]?.value || 0;
    }
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: e.response?.data || e.message });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const { message } = req.body;
    const m = (message || '').toLowerCase();
    let reply = 'Main aapka Instagram AI Agent hoon. ';
    if (m.includes('stats') || m.includes('insight')) {
      const data = await graphGet(IG_USER_ID, { fields: 'followers_count,media_count' });
      reply += `Aapke ${data.followers_count} followers aur ${data.media_count} posts hain.`;
    } else if (m.includes('post') || m.includes('publish')) {
      reply += 'Publish tab se media URL aur caption dekar post karein.';
    } else {
      reply += 'Stats, posts, comments ya insights ke baare mein poochein.';
    }
    res.json({ reply });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
