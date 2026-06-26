import { useState, useCallback } from "react";

const STEPS = ["setup", "fetch", "analyse", "results"];

const stepLabels = ["API Setup", "Fetch Videos", "AI Analysis", "Insights"];

function SetupGuide({ apiKey, setApiKey, channelId, setChannelId, onNext }) {
  const [showKeyInstructions, setShowKeyInstructions] = useState(false);
  const [showChannelInstructions, setShowChannelInstructions] = useState(false);

  return (
    <div className="setup-panel">
      <div className="panel-header">
        <div className="panel-icon">⚙️</div>
        <h2>Connect Your YouTube Channel</h2>
        <p>You'll need a free YouTube Data API key and your Channel ID</p>
      </div>

      <div className="field-group">
        <div className="field-label-row">
          <label>YouTube Data API Key</label>
          <button className="help-btn" onClick={() => setShowKeyInstructions(!showKeyInstructions)}>
            {showKeyInstructions ? "Hide" : "How to get this →"}
          </button>
        </div>

        {showKeyInstructions && (
          <div className="instructions-box">
            <ol>
              <li>Go to <strong>console.cloud.google.com</strong></li>
              <li>Create a new project (or select existing)</li>
              <li>Go to <strong>APIs & Services → Library</strong></li>
              <li>Search for <strong>"YouTube Data API v3"</strong> and enable it</li>
              <li>Go to <strong>APIs & Services → Credentials</strong></li>
              <li>Click <strong>Create Credentials → API Key</strong></li>
              <li>Copy the key and paste it below</li>
            </ol>
            <p className="note">✅ Free tier gives 10,000 units/day — more than enough</p>
          </div>
        )}

        <input
          type="password"
          className="text-input"
          placeholder="AIzaSy..."
          value={apiKey}
          onChange={e => setApiKey(e.target.value)}
        />
      </div>

      <div className="field-group">
        <div className="field-label-row">
          <label>Your Channel ID</label>
          <button className="help-btn" onClick={() => setShowChannelInstructions(!showChannelInstructions)}>
            {showChannelInstructions ? "Hide" : "How to find this →"}
          </button>
        </div>

        {showChannelInstructions && (
          <div className="instructions-box">
            <ol>
              <li>Go to <strong>YouTube Studio</strong> (studio.youtube.com)</li>
              <li>Click your profile picture → <strong>Settings</strong></li>
              <li>Go to <strong>Channel → Advanced settings</strong></li>
              <li>Copy your <strong>Channel ID</strong> (starts with UC...)</li>
            </ol>
            <p className="note">💡 Or look at your channel URL: youtube.com/channel/<strong>UCxxxxxxx</strong></p>
          </div>
        )}

        <input
          type="text"
          className="text-input"
          placeholder="UCxxxxxxxxxxxxxxxxxxxxxxxx"
          value={channelId}
          onChange={e => setChannelId(e.target.value)}
        />
      </div>

      <button
        className="primary-btn"
        disabled={!apiKey.trim() || !channelId.trim()}
        onClick={onNext}
      >
        Connect Channel →
      </button>
    </div>
  );
}

function FetchPanel({ apiKey, channelId, videos, setVideos, onNext }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [maxResults, setMaxResults] = useState(20);
  const [fetchTranscripts, setFetchTranscripts] = useState(true);
  const [progress, setProgress] = useState("");

  const fetchVideos = async () => {
    setLoading(true);
    setError("");
    setVideos([]);
    setProgress("Fetching your Shorts...");

    try {
      // 1. Get uploads playlist ID
      const channelRes = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=contentDetails,snippet&id=${channelId}&key=${apiKey}`
      );
      const channelData = await channelRes.json();

      if (!channelData.items || channelData.items.length === 0) {
        throw new Error("Channel not found. Check your Channel ID.");
      }

      const uploadsPlaylistId = channelData.items[0].contentDetails.relatedPlaylists.uploads;
      const channelTitle = channelData.items[0].snippet.title;

      setProgress(`Found channel: ${channelTitle}. Fetching videos...`);

      // 2. Get videos from uploads playlist
      let allVideoIds = [];
      let pageToken = "";
      let fetched = 0;

      while (fetched < maxResults) {
        const batchSize = Math.min(50, maxResults - fetched);
        const playlistRes = await fetch(
          `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${uploadsPlaylistId}&maxResults=${batchSize}&pageToken=${pageToken}&key=${apiKey}`
        );
        const playlistData = await playlistRes.json();

        if (playlistData.error) throw new Error(playlistData.error.message);

        const ids = playlistData.items.map(i => i.contentDetails.videoId);
        allVideoIds = [...allVideoIds, ...ids];
        fetched += ids.length;

        if (!playlistData.nextPageToken || fetched >= maxResults) break;
        pageToken = playlistData.nextPageToken;
      }

      setProgress(`Found ${allVideoIds.length} videos. Fetching stats...`);

      // 3. Get video details + stats
      const chunks = [];
      for (let i = 0; i < allVideoIds.length; i += 50) {
        chunks.push(allVideoIds.slice(i, i + 50));
      }

      let allVideos = [];
      for (const chunk of chunks) {
        const statsRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${chunk.join(",")}&key=${apiKey}`
        );
        const statsData = await statsRes.json();
        if (statsData.error) throw new Error(statsData.error.message);
        allVideos = [...allVideos, ...statsData.items];
      }

      // 4. Filter for Shorts (under 60 seconds)
      const shorts = allVideos.filter(v => {
        const dur = v.contentDetails.duration;
        const match = dur.match(/PT(?:(\d+)M)?(?:(\d+)S)?/);
        if (!match) return false;
        const mins = parseInt(match[1] || 0);
        const secs = parseInt(match[2] || 0);
        return mins === 0 && secs <= 60;
      });

      setProgress(`Found ${shorts.length} Shorts. ${fetchTranscripts ? "Fetching transcripts..." : "Done!"}`);

      // 5. Optionally fetch captions
      let videosWithTranscripts = shorts;
      if (fetchTranscripts) {
        videosWithTranscripts = await Promise.all(
          shorts.map(async (video, i) => {
            try {
              setProgress(`Fetching transcript ${i + 1}/${shorts.length}...`);
              const captionsRes = await fetch(
                `https://www.googleapis.com/youtube/v3/captions?part=snippet&videoId=${video.id}&key=${apiKey}`
              );
              const captionsData = await captionsRes.json();

              let transcript = null;
              if (captionsData.items && captionsData.items.length > 0) {
                // Note: downloading caption content requires OAuth, but we can note caption availability
                const autoCaption = captionsData.items.find(c =>
                  c.snippet.trackKind === "asr" || c.snippet.trackKind === "standard"
                );
                if (autoCaption) {
                  transcript = `[Captions available - Track: ${autoCaption.snippet.name || "Auto-generated"}, Language: ${autoCaption.snippet.language}]`;
                }
              }

              return { ...video, transcript };
            } catch {
              return { ...video, transcript: null };
            }
          })
        );
      }

      setVideos(videosWithTranscripts);
      setProgress(`✅ Loaded ${videosWithTranscripts.length} Shorts successfully!`);
    } catch (err) {
      setError(err.message || "Failed to fetch videos. Check your API key and Channel ID.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="setup-panel">
      <div className="panel-header">
        <div className="panel-icon">📥</div>
        <h2>Fetch Your Shorts</h2>
        <p>Pull your recent YouTube Shorts and their performance data</p>
      </div>

      <div className="options-row">
        <div className="field-group small">
          <label>Number of videos to analyse</label>
          <select className="select-input" value={maxResults} onChange={e => setMaxResults(Number(e.target.value))}>
            <option value={10}>Last 10 Shorts</option>
            <option value={20}>Last 20 Shorts</option>
            <option value={50}>Last 50 Shorts</option>
            <option value={100}>Last 100 Shorts</option>
          </select>
        </div>

        <div className="field-group small">
          <label>Transcript detection</label>
          <div className="toggle-row">
            <div
              className={`toggle ${fetchTranscripts ? "on" : ""}`}
              onClick={() => setFetchTranscripts(!fetchTranscripts)}
            >
              <div className="toggle-thumb" />
            </div>
            <span>{fetchTranscripts ? "Enabled" : "Disabled"}</span>
          </div>
        </div>
      </div>

      {progress && <div className="progress-msg">{progress}</div>}
      {error && <div className="error-msg">❌ {error}</div>}

      {videos.length > 0 && (
        <div className="videos-preview">
          <h3>{videos.length} Shorts loaded</h3>
          <div className="video-list">
            {videos.slice(0, 5).map(v => (
              <div key={v.id} className="video-row">
                <img src={v.snippet.thumbnails?.default?.url} alt="" className="thumb" />
                <div className="video-meta">
                  <div className="video-title">{v.snippet.title}</div>
                  <div className="video-stats">
                    👁 {Number(v.statistics.viewCount || 0).toLocaleString()} &nbsp;
                    ❤️ {Number(v.statistics.likeCount || 0).toLocaleString()} &nbsp;
                    💬 {Number(v.statistics.commentCount || 0).toLocaleString()}
                  </div>
                </div>
              </div>
            ))}
            {videos.length > 5 && <div className="more-count">+ {videos.length - 5} more videos</div>}
          </div>
        </div>
      )}

      <div className="btn-row">
        <button className="primary-btn" onClick={fetchVideos} disabled={loading}>
          {loading ? "Fetching..." : "Fetch My Shorts"}
        </button>
        {videos.length > 0 && (
          <button className="secondary-btn" onClick={onNext}>
            Analyse with AI →
          </button>
        )}
      </div>
    </div>
  );
}

function AnalysePanel({ videos, onResults }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [niche, setNiche] = useState("");
  const [goals, setGoals] = useState("");

  const analyse = async () => {
    setLoading(true);
    setError("");

    const videoSummary = videos.map(v => ({
      title: v.snippet.title,
      description: v.snippet.description?.slice(0, 300),
      tags: v.snippet.tags?.slice(0, 10)?.join(", ") || "none",
      views: Number(v.statistics.viewCount || 0),
      likes: Number(v.statistics.likeCount || 0),
      comments: Number(v.statistics.commentCount || 0),
      publishedAt: v.snippet.publishedAt?.slice(0, 10),
      hasTranscript: !!v.transcript,
      transcript: v.transcript || null,
      duration: v.contentDetails.duration,
      engagementRate: v.statistics.viewCount > 0
        ? ((Number(v.statistics.likeCount || 0) + Number(v.statistics.commentCount || 0)) / Number(v.statistics.viewCount) * 100).toFixed(2) + "%"
        : "0%"
    }));

    const prompt = `You are an expert YouTube Shorts content strategist. Analyse this creator's Shorts performance data and provide deep, actionable insights.

CHANNEL NICHE/TOPIC: ${niche || "Not specified — infer from video titles"}
CREATOR GOALS: ${goals || "Grow views and subscribers"}

VIDEO DATA (${videos.length} Shorts):
${JSON.stringify(videoSummary, null, 2)}

Provide a comprehensive analysis in the following JSON structure:
{
  "channelSummary": {
    "inferredNiche": "string",
    "avgViews": number,
    "avgLikes": number,
    "avgEngagementRate": "string",
    "totalVideosAnalysed": number,
    "overallHealth": "Excellent|Good|Needs Work|Poor",
    "healthReason": "string"
  },
  "topPerformers": [
    {
      "title": "string",
      "views": number,
      "whyItWorked": "string"
    }
  ],
  "underperformers": [
    {
      "title": "string",
      "views": number,
      "whyItStruggled": "string"
    }
  ],
  "patterns": {
    "whatWorks": ["string"],
    "whatDoesnt": ["string"],
    "bestTopics": ["string"],
    "bestTitleFormulas": ["string"],
    "bestPostingPatterns": "string"
  },
  "contentIdeas": [
    {
      "title": "string",
      "hook": "string",
      "whyItWillWork": "string",
      "estimatedPotential": "High|Medium|Viral potential"
    }
  ],
  "hookAnalysis": {
    "score": "1-10",
    "feedback": "string",
    "improvements": ["string"]
  },
  "seoInsights": {
    "titleStrengths": ["string"],
    "titleWeaknesses": ["string"],
    "tagSuggestions": ["string"],
    "descriptionTips": "string"
  },
  "actionPlan": [
    {
      "priority": "Immediate|This Week|This Month",
      "action": "string",
      "expectedImpact": "string"
    }
  ]
}

Return ONLY valid JSON, no markdown, no preamble.`;

    try {
      // Calls our own secure serverless function (/api/analyse.js)
      // instead of the Anthropic API directly — this keeps your
      // ANTHROPIC_API_KEY hidden on the server, never exposed in the browser.
      const response = await fetch("/api/analyse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt })
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`Server error: ${errBody}`);
      }

      const data = await response.json();
      const text = data.content?.map(i => i.text || "").join("") || "";
      const clean = text.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(clean);
      onResults(parsed);
    } catch (err) {
      setError("Analysis failed. Please try again. " + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="setup-panel">
      <div className="panel-header">
        <div className="panel-icon">🤖</div>
        <h2>AI Analysis</h2>
        <p>Claude will deeply analyse your {videos.length} Shorts for patterns, insights and ideas</p>
      </div>

      <div className="field-group">
        <label>Your niche / content topic <span className="optional">(optional but improves results)</span></label>
        <input
          type="text"
          className="text-input"
          placeholder="e.g. fitness, cooking, finance tips, comedy, travel..."
          value={niche}
          onChange={e => setNiche(e.target.value)}
        />
      </div>

      <div className="field-group">
        <label>Your main goal <span className="optional">(optional)</span></label>
        <input
          type="text"
          className="text-input"
          placeholder="e.g. grow to 10k subscribers, increase views, go viral..."
          value={goals}
          onChange={e => setGoals(e.target.value)}
        />
      </div>

      <div className="analysis-preview">
        <h3>Claude will analyse:</h3>
        <div className="analysis-items">
          {["📊 Performance patterns across all your Shorts", "🎯 What makes your top videos succeed", "📉 Why underperformers struggled", "💡 10 specific content ideas tailored to your channel", "🎣 Hook quality and improvement tips", "🔍 SEO & title optimisation", "📋 Prioritised action plan"].map(item => (
            <div key={item} className="analysis-item">{item}</div>
          ))}
        </div>
      </div>

      {error && <div className="error-msg">❌ {error}</div>}

      <button className="primary-btn large" onClick={analyse} disabled={loading}>
        {loading ? (
          <span className="loading-text">
            <span className="spinner" />
            Analysing {videos.length} videos...
          </span>
        ) : "Run AI Analysis →"}
      </button>
    </div>
  );
}

function ResultsPanel({ results, videos, onReset }) {
  const [activeTab, setActiveTab] = useState("overview");

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "performers", label: "Top/Bottom" },
    { id: "ideas", label: "Content Ideas" },
    { id: "seo", label: "SEO & Hooks" },
    { id: "action", label: "Action Plan" },
  ];

  const healthColor = {
    "Excellent": "#00e676",
    "Good": "#69f0ae",
    "Needs Work": "#ffab40",
    "Poor": "#ff5252"
  };

  return (
    <div className="results-panel">
      <div className="results-header">
        <div className="results-title-row">
          <h2>Channel Analysis Complete</h2>
          <button className="reset-btn" onClick={onReset}>← Start Over</button>
        </div>
        <div className="channel-health" style={{ borderColor: healthColor[results.channelSummary?.overallHealth] }}>
          <span className="health-label">Channel Health</span>
          <span className="health-value" style={{ color: healthColor[results.channelSummary?.overallHealth] }}>
            {results.channelSummary?.overallHealth}
          </span>
          <span className="health-reason">{results.channelSummary?.healthReason}</span>
        </div>

        <div className="stats-grid">
          {[
            { label: "Videos Analysed", value: results.channelSummary?.totalVideosAnalysed },
            { label: "Avg Views", value: Number(results.channelSummary?.avgViews || 0).toLocaleString() },
            { label: "Avg Likes", value: Number(results.channelSummary?.avgLikes || 0).toLocaleString() },
            { label: "Avg Engagement", value: results.channelSummary?.avgEngagementRate },
            { label: "Inferred Niche", value: results.channelSummary?.inferredNiche },
          ].map(s => (
            <div key={s.label} className="stat-card">
              <div className="stat-value">{s.value}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="tabs">
        {tabs.map(t => (
          <button
            key={t.id}
            className={`tab ${activeTab === t.id ? "active" : ""}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="tab-content">
        {activeTab === "overview" && (
          <div className="tab-pane">
            <div className="two-col">
              <div className="insight-card green">
                <h3>✅ What's Working</h3>
                <ul>{results.patterns?.whatWorks?.map((w, i) => <li key={i}>{w}</li>)}</ul>
              </div>
              <div className="insight-card red">
                <h3>⚠️ What's Not Working</h3>
                <ul>{results.patterns?.whatDoesnt?.map((w, i) => <li key={i}>{w}</li>)}</ul>
              </div>
            </div>
            <div className="insight-card blue">
              <h3>🏆 Best Title Formulas for Your Channel</h3>
              <div className="formula-list">
                {results.patterns?.bestTitleFormulas?.map((f, i) => (
                  <div key={i} className="formula-tag">{f}</div>
                ))}
              </div>
            </div>
            <div className="insight-card">
              <h3>📅 Best Posting Patterns</h3>
              <p>{results.patterns?.bestPostingPatterns}</p>
            </div>
          </div>
        )}

        {activeTab === "performers" && (
          <div className="tab-pane">
            <h3 className="section-title">🏆 Top Performers — Why They Worked</h3>
            {results.topPerformers?.map((v, i) => (
              <div key={i} className="performer-card top">
                <div className="performer-rank">#{i + 1}</div>
                <div className="performer-info">
                  <div className="performer-title">{v.title}</div>
                  <div className="performer-views">👁 {Number(v.views).toLocaleString()} views</div>
                  <div className="performer-reason">{v.whyItWorked}</div>
                </div>
              </div>
            ))}
            <h3 className="section-title mt">📉 Underperformers — What Held Them Back</h3>
            {results.underperformers?.map((v, i) => (
              <div key={i} className="performer-card low">
                <div className="performer-info">
                  <div className="performer-title">{v.title}</div>
                  <div className="performer-views">👁 {Number(v.views).toLocaleString()} views</div>
                  <div className="performer-reason">{v.whyItStruggled}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "ideas" && (
          <div className="tab-pane">
            <h3 className="section-title">💡 Content Ideas Tailored to Your Channel</h3>
            {results.contentIdeas?.map((idea, i) => (
              <div key={i} className="idea-card">
                <div className="idea-header">
                  <span className="idea-num">{i + 1}</span>
                  <span className={`potential-badge ${idea.estimatedPotential?.toLowerCase().replace(" ", "-")}`}>
                    {idea.estimatedPotential}
                  </span>
                </div>
                <div className="idea-title">{idea.title}</div>
                <div className="idea-hook"><strong>Hook:</strong> {idea.hook}</div>
                <div className="idea-why">{idea.whyItWillWork}</div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "seo" && (
          <div className="tab-pane">
            <div className="hook-score-card">
              <div className="hook-score-num">{results.hookAnalysis?.score}<span>/10</span></div>
              <div className="hook-score-label">Hook Score</div>
              <p>{results.hookAnalysis?.feedback}</p>
            </div>
            <div className="insight-card">
              <h3>🎣 Hook Improvements</h3>
              <ul>{results.hookAnalysis?.improvements?.map((h, i) => <li key={i}>{h}</li>)}</ul>
            </div>
            <div className="two-col">
              <div className="insight-card green">
                <h3>✅ Title Strengths</h3>
                <ul>{results.seoInsights?.titleStrengths?.map((s, i) => <li key={i}>{s}</li>)}</ul>
              </div>
              <div className="insight-card red">
                <h3>⚠️ Title Weaknesses</h3>
                <ul>{results.seoInsights?.titleWeaknesses?.map((s, i) => <li key={i}>{s}</li>)}</ul>
              </div>
            </div>
            <div className="insight-card blue">
              <h3>🏷️ Suggested Tags</h3>
              <div className="formula-list">
                {results.seoInsights?.tagSuggestions?.map((t, i) => (
                  <div key={i} className="formula-tag">{t}</div>
                ))}
              </div>
            </div>
            <div className="insight-card">
              <h3>📝 Description Tips</h3>
              <p>{results.seoInsights?.descriptionTips}</p>
            </div>
          </div>
        )}

        {activeTab === "action" && (
          <div className="tab-pane">
            <h3 className="section-title">📋 Your Prioritised Action Plan</h3>
            {results.actionPlan?.map((item, i) => (
              <div key={i} className={`action-card priority-${item.priority?.toLowerCase().replace(" ", "-")}`}>
                <div className="action-priority">{item.priority}</div>
                <div className="action-text">{item.action}</div>
                <div className="action-impact">Expected impact: {item.expectedImpact}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [step, setStep] = useState(0);
  const [apiKey, setApiKey] = useState("");
  const [channelId, setChannelId] = useState("");
  const [videos, setVideos] = useState([]);
  const [results, setResults] = useState(null);

  const handleResults = useCallback((r) => {
    setResults(r);
    setStep(3);
  }, []);

  const handleReset = () => {
    setStep(0);
    setVideos([]);
    setResults(null);
  };

  return (
    <div className="app">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=DM+Sans:wght@300;400;500&display=swap');

        * { box-sizing: border-box; margin: 0; padding: 0; }

        .app {
          min-height: 100vh;
          background: #0a0a0f;
          background-image: radial-gradient(ellipse at 20% 20%, rgba(255,60,0,0.08) 0%, transparent 60%),
                            radial-gradient(ellipse at 80% 80%, rgba(255,0,100,0.06) 0%, transparent 60%);
          font-family: 'DM Sans', sans-serif;
          color: #e8e8f0;
          padding: 24px 16px 60px;
        }

        .header {
          text-align: center;
          margin-bottom: 36px;
        }

        .header h1 {
          font-family: 'Syne', sans-serif;
          font-weight: 800;
          font-size: clamp(1.8rem, 5vw, 2.8rem);
          background: linear-gradient(135deg, #ff3c00, #ff0064, #ff3c00);
          background-size: 200%;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          letter-spacing: -0.02em;
          line-height: 1.1;
        }

        .header p {
          color: #888;
          margin-top: 8px;
          font-size: 0.95rem;
        }

        .progress-bar {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0;
          margin-bottom: 32px;
          max-width: 500px;
          margin-left: auto;
          margin-right: auto;
        }

        .progress-step {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          flex: 1;
          position: relative;
        }

        .progress-step:not(:last-child)::after {
          content: '';
          position: absolute;
          top: 14px;
          left: 50%;
          width: 100%;
          height: 2px;
          background: #222;
          z-index: 0;
        }

        .progress-step.done:not(:last-child)::after {
          background: linear-gradient(90deg, #ff3c00, #ff0064);
        }

        .step-dot {
          width: 28px; height: 28px;
          border-radius: 50%;
          background: #181820;
          border: 2px solid #333;
          display: flex; align-items: center; justify-content: center;
          font-size: 0.7rem;
          font-weight: 700;
          color: #555;
          position: relative;
          z-index: 1;
          transition: all 0.3s;
        }

        .progress-step.active .step-dot {
          border-color: #ff3c00;
          background: rgba(255,60,0,0.15);
          color: #ff3c00;
          box-shadow: 0 0 12px rgba(255,60,0,0.4);
        }

        .progress-step.done .step-dot {
          background: linear-gradient(135deg, #ff3c00, #ff0064);
          border-color: transparent;
          color: white;
        }

        .step-label {
          font-size: 0.65rem;
          color: #444;
          font-weight: 500;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          white-space: nowrap;
        }

        .progress-step.active .step-label { color: #ff3c00; }
        .progress-step.done .step-label { color: #888; }

        .setup-panel, .results-panel {
          max-width: 680px;
          margin: 0 auto;
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 20px;
          padding: 32px;
        }

        .panel-header {
          text-align: center;
          margin-bottom: 32px;
        }

        .panel-icon {
          font-size: 2.5rem;
          margin-bottom: 12px;
        }

        .panel-header h2 {
          font-family: 'Syne', sans-serif;
          font-size: 1.6rem;
          font-weight: 700;
          color: #f0f0f8;
          margin-bottom: 8px;
        }

        .panel-header p { color: #888; font-size: 0.9rem; }

        .field-group {
          margin-bottom: 20px;
        }

        .field-group label {
          display: block;
          font-size: 0.85rem;
          font-weight: 500;
          color: #aaa;
          margin-bottom: 8px;
          font-family: 'Syne', sans-serif;
        }

        .optional { color: #555; font-weight: 400; }

        .field-label-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 8px;
        }

        .field-label-row label { margin-bottom: 0; }

        .help-btn {
          background: none;
          border: 1px solid rgba(255,60,0,0.3);
          color: #ff3c00;
          font-size: 0.75rem;
          padding: 3px 10px;
          border-radius: 20px;
          cursor: pointer;
          font-family: 'DM Sans', sans-serif;
          transition: all 0.2s;
        }

        .help-btn:hover { background: rgba(255,60,0,0.1); }

        .instructions-box {
          background: rgba(255,60,0,0.05);
          border: 1px solid rgba(255,60,0,0.15);
          border-radius: 10px;
          padding: 16px 20px;
          margin-bottom: 12px;
          font-size: 0.85rem;
          color: #ccc;
        }

        .instructions-box ol {
          padding-left: 18px;
          line-height: 2;
        }

        .instructions-box strong { color: #ff3c00; }
        .instructions-box .note {
          margin-top: 10px;
          color: #69f0ae;
          font-size: 0.8rem;
        }

        .text-input, .select-input {
          width: 100%;
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 10px;
          padding: 12px 16px;
          color: #e8e8f0;
          font-size: 0.9rem;
          font-family: 'DM Sans', sans-serif;
          outline: none;
          transition: border-color 0.2s;
        }

        .text-input:focus, .select-input:focus {
          border-color: rgba(255,60,0,0.4);
        }

        .select-input { cursor: pointer; }

        .options-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
          margin-bottom: 20px;
        }

        .toggle-row {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-top: 8px;
          font-size: 0.9rem;
          color: #aaa;
        }

        .toggle {
          width: 44px; height: 24px;
          background: #222;
          border-radius: 12px;
          cursor: pointer;
          position: relative;
          transition: background 0.2s;
          border: 1px solid #333;
        }

        .toggle.on {
          background: linear-gradient(90deg, #ff3c00, #ff0064);
          border-color: transparent;
        }

        .toggle-thumb {
          width: 18px; height: 18px;
          background: white;
          border-radius: 50%;
          position: absolute;
          top: 2px; left: 3px;
          transition: left 0.2s;
          box-shadow: 0 1px 3px rgba(0,0,0,0.4);
        }

        .toggle.on .toggle-thumb { left: 23px; }

        .progress-msg {
          background: rgba(105,240,174,0.08);
          border: 1px solid rgba(105,240,174,0.2);
          border-radius: 8px;
          padding: 10px 16px;
          font-size: 0.85rem;
          color: #69f0ae;
          margin-bottom: 16px;
        }

        .error-msg {
          background: rgba(255,82,82,0.08);
          border: 1px solid rgba(255,82,82,0.2);
          border-radius: 8px;
          padding: 10px 16px;
          font-size: 0.85rem;
          color: #ff5252;
          margin-bottom: 16px;
        }

        .videos-preview {
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.06);
          border-radius: 12px;
          padding: 16px;
          margin-bottom: 20px;
        }

        .videos-preview h3 {
          font-family: 'Syne', sans-serif;
          font-size: 0.9rem;
          color: #888;
          margin-bottom: 12px;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        .video-row {
          display: flex;
          gap: 12px;
          padding: 8px 0;
          border-bottom: 1px solid rgba(255,255,255,0.05);
        }

        .video-row:last-child { border-bottom: none; }

        .thumb {
          width: 48px; height: 48px;
          border-radius: 6px;
          object-fit: cover;
          flex-shrink: 0;
        }

        .video-meta { flex: 1; min-width: 0; }
        .video-title {
          font-size: 0.85rem;
          color: #ddd;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          margin-bottom: 4px;
        }

        .video-stats { font-size: 0.75rem; color: #666; }
        .more-count { font-size: 0.8rem; color: #555; padding: 8px 0 0; text-align: center; }

        .btn-row {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
        }

        .primary-btn {
          flex: 1;
          background: linear-gradient(135deg, #ff3c00, #ff0064);
          color: white;
          border: none;
          border-radius: 12px;
          padding: 14px 24px;
          font-size: 0.95rem;
          font-weight: 600;
          font-family: 'Syne', sans-serif;
          cursor: pointer;
          transition: opacity 0.2s, transform 0.1s;
          min-width: 160px;
        }

        .primary-btn.large { padding: 16px 32px; font-size: 1rem; }

        .primary-btn:hover:not(:disabled) { opacity: 0.9; transform: translateY(-1px); }
        .primary-btn:disabled { opacity: 0.4; cursor: not-allowed; }

        .secondary-btn {
          flex: 1;
          background: rgba(255,255,255,0.05);
          color: #e8e8f0;
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 12px;
          padding: 14px 24px;
          font-size: 0.95rem;
          font-weight: 600;
          font-family: 'Syne', sans-serif;
          cursor: pointer;
          transition: all 0.2s;
          min-width: 160px;
        }

        .secondary-btn:hover { background: rgba(255,255,255,0.08); }

        .analysis-preview {
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.06);
          border-radius: 12px;
          padding: 20px;
          margin-bottom: 24px;
        }

        .analysis-preview h3 {
          font-family: 'Syne', sans-serif;
          font-size: 0.85rem;
          color: #666;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          margin-bottom: 12px;
        }

        .analysis-items { display: flex; flex-direction: column; gap: 8px; }
        .analysis-item { font-size: 0.9rem; color: #bbb; }

        .loading-text {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
        }

        .spinner {
          width: 16px; height: 16px;
          border: 2px solid rgba(255,255,255,0.3);
          border-top-color: white;
          border-radius: 50%;
          animation: spin 0.7s linear infinite;
          display: inline-block;
        }

        @keyframes spin { to { transform: rotate(360deg); } }

        /* Results */
        .results-header { margin-bottom: 24px; }

        .results-title-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 16px;
        }

        .results-title-row h2 {
          font-family: 'Syne', sans-serif;
          font-size: 1.4rem;
          font-weight: 700;
        }

        .reset-btn {
          background: none;
          border: 1px solid #333;
          color: #888;
          font-size: 0.8rem;
          padding: 6px 14px;
          border-radius: 8px;
          cursor: pointer;
          font-family: 'DM Sans', sans-serif;
          transition: all 0.2s;
        }

        .reset-btn:hover { border-color: #555; color: #ccc; }

        .channel-health {
          border: 1px solid;
          border-radius: 12px;
          padding: 16px 20px;
          display: flex;
          align-items: center;
          gap: 16px;
          margin-bottom: 20px;
          background: rgba(255,255,255,0.02);
        }

        .health-label {
          font-size: 0.75rem;
          color: #666;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          white-space: nowrap;
        }

        .health-value {
          font-family: 'Syne', sans-serif;
          font-size: 1.1rem;
          font-weight: 700;
          white-space: nowrap;
        }

        .health-reason { font-size: 0.85rem; color: #999; }

        .stats-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
          gap: 10px;
          margin-bottom: 8px;
        }

        .stat-card {
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.06);
          border-radius: 10px;
          padding: 12px;
          text-align: center;
        }

        .stat-value {
          font-family: 'Syne', sans-serif;
          font-size: 1rem;
          font-weight: 700;
          color: #f0f0f8;
          margin-bottom: 4px;
        }

        .stat-label { font-size: 0.7rem; color: #666; text-transform: uppercase; letter-spacing: 0.04em; }

        .tabs {
          display: flex;
          gap: 4px;
          border-bottom: 1px solid rgba(255,255,255,0.08);
          margin-bottom: 24px;
          overflow-x: auto;
          padding-bottom: 0;
        }

        .tab {
          background: none;
          border: none;
          color: #666;
          font-size: 0.85rem;
          font-family: 'Syne', sans-serif;
          font-weight: 600;
          padding: 10px 16px;
          cursor: pointer;
          border-bottom: 2px solid transparent;
          white-space: nowrap;
          transition: all 0.2s;
        }

        .tab:hover { color: #aaa; }
        .tab.active {
          color: #ff3c00;
          border-bottom-color: #ff3c00;
        }

        .tab-pane { display: flex; flex-direction: column; gap: 16px; }

        .two-col {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
        }

        @media (max-width: 500px) { .two-col { grid-template-columns: 1fr; } }

        .insight-card {
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.07);
          border-radius: 12px;
          padding: 18px;
        }

        .insight-card h3 {
          font-family: 'Syne', sans-serif;
          font-size: 0.9rem;
          margin-bottom: 12px;
          color: #ddd;
        }

        .insight-card ul { padding-left: 18px; }
        .insight-card li { font-size: 0.88rem; color: #bbb; line-height: 1.7; }
        .insight-card p { font-size: 0.88rem; color: #bbb; line-height: 1.6; }

        .insight-card.green { border-color: rgba(105,240,174,0.15); }
        .insight-card.green h3 { color: #69f0ae; }
        .insight-card.red { border-color: rgba(255,82,82,0.15); }
        .insight-card.red h3 { color: #ff7070; }
        .insight-card.blue { border-color: rgba(100,181,246,0.15); }
        .insight-card.blue h3 { color: #64b5f6; }

        .formula-list { display: flex; flex-wrap: wrap; gap: 8px; }
        .formula-tag {
          background: rgba(255,60,0,0.1);
          border: 1px solid rgba(255,60,0,0.2);
          color: #ff8060;
          font-size: 0.8rem;
          padding: 4px 12px;
          border-radius: 20px;
        }

        .section-title {
          font-family: 'Syne', sans-serif;
          font-size: 1rem;
          font-weight: 700;
          color: #ddd;
        }

        .mt { margin-top: 8px; }

        .performer-card {
          display: flex;
          gap: 14px;
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.07);
          border-radius: 12px;
          padding: 16px;
        }

        .performer-card.top { border-left: 3px solid #69f0ae; }
        .performer-card.low { border-left: 3px solid #ff5252; }

        .performer-rank {
          font-family: 'Syne', sans-serif;
          font-size: 1.2rem;
          font-weight: 800;
          color: #555;
          width: 28px;
          flex-shrink: 0;
          padding-top: 2px;
        }

        .performer-title { font-size: 0.9rem; color: #e0e0e8; margin-bottom: 4px; font-weight: 500; }
        .performer-views { font-size: 0.8rem; color: #888; margin-bottom: 8px; }
        .performer-reason { font-size: 0.85rem; color: #aaa; line-height: 1.5; }

        .idea-card {
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.07);
          border-radius: 12px;
          padding: 18px;
        }

        .idea-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 10px;
        }

        .idea-num {
          font-family: 'Syne', sans-serif;
          font-size: 0.8rem;
          color: #555;
          font-weight: 800;
        }

        .potential-badge {
          font-size: 0.72rem;
          font-weight: 700;
          padding: 3px 10px;
          border-radius: 20px;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .potential-badge.high { background: rgba(105,240,174,0.15); color: #69f0ae; }
        .potential-badge.medium { background: rgba(255,171,64,0.15); color: #ffab40; }
        .potential-badge.viral-potential { background: rgba(255,60,0,0.15); color: #ff6040; }

        .idea-title {
          font-family: 'Syne', sans-serif;
          font-size: 1rem;
          font-weight: 700;
          color: #f0f0f8;
          margin-bottom: 8px;
        }

        .idea-hook {
          font-size: 0.85rem;
          color: #aaa;
          margin-bottom: 8px;
          padding: 8px 12px;
          background: rgba(255,255,255,0.03);
          border-radius: 8px;
          border-left: 2px solid #ff3c00;
        }

        .idea-why { font-size: 0.85rem; color: #888; line-height: 1.5; }

        .hook-score-card {
          background: linear-gradient(135deg, rgba(255,60,0,0.1), rgba(255,0,100,0.1));
          border: 1px solid rgba(255,60,0,0.2);
          border-radius: 16px;
          padding: 24px;
          text-align: center;
        }

        .hook-score-num {
          font-family: 'Syne', sans-serif;
          font-size: 3rem;
          font-weight: 800;
          color: #ff3c00;
          line-height: 1;
        }

        .hook-score-num span { font-size: 1.5rem; color: #666; }
        .hook-score-label { font-size: 0.75rem; color: #888; text-transform: uppercase; letter-spacing: 0.1em; margin: 6px 0 12px; }
        .hook-score-card p { font-size: 0.9rem; color: #bbb; line-height: 1.5; }

        .action-card {
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.07);
          border-radius: 12px;
          padding: 16px 18px;
        }

        .action-priority {
          font-size: 0.7rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          margin-bottom: 8px;
        }

        .action-card.priority-immediate .action-priority { color: #ff5252; }
        .action-card.priority-this-week .action-priority { color: #ffab40; }
        .action-card.priority-this-month .action-priority { color: #64b5f6; }

        .action-text { font-size: 0.9rem; color: #ddd; margin-bottom: 8px; line-height: 1.5; }
        .action-impact { font-size: 0.8rem; color: #666; }

        @media (max-width: 600px) {
          .setup-panel, .results-panel { padding: 20px 16px; }
          .options-row { grid-template-columns: 1fr; }
          .channel-health { flex-wrap: wrap; }
        }
      `}</style>

      <div className="header">
        <h1>Shorts Analyser</h1>
        <p>Powered by YouTube API + Claude AI</p>
      </div>

      <div className="progress-bar">
        {stepLabels.map((label, i) => (
          <div key={i} className={`progress-step ${i < step ? "done" : ""} ${i === step ? "active" : ""}`}>
            <div className="step-dot">{i < step ? "✓" : i + 1}</div>
            <div className="step-label">{label}</div>
          </div>
        ))}
      </div>

      {step === 0 && (
        <SetupGuide
          apiKey={apiKey} setApiKey={setApiKey}
          channelId={channelId} setChannelId={setChannelId}
          onNext={() => setStep(1)}
        />
      )}

      {step === 1 && (
        <FetchPanel
          apiKey={apiKey} channelId={channelId}
          videos={videos} setVideos={setVideos}
          onNext={() => setStep(2)}
        />
      )}

      {step === 2 && (
        <AnalysePanel videos={videos} onResults={handleResults} />
      )}

      {step === 3 && results && (
        <ResultsPanel results={results} videos={videos} onReset={handleReset} />
      )}
    </div>
  );
}
