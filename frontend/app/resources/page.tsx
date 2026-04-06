import Link from 'next/link';

export default function ResourcesPage() {
    return (
        <main className="resources-page">
            <div className="resources-inner">
                <p className="resources-back">
                <Link href="/">← Back to tutor</Link>
                </p>
                <h1>Resources</h1> 
                <p className="resources-intro">
                    Optional readings on growth mindset and communication. These are for your own
                    learningl they are not required to use the tutor.
                </p>

                <ul className='resources-list'>
                    <li className="resource-card">
                        <h2>A Self-Served AI Tutor for Growth Mindset Teaching</h2>
                        <p>Short description of why this paper is useful (edit this sentence).</p>
                        <a
                            href="/papers/A_Self-Served_AI_Tutor_for_Growth_Mindset_Teaching.pdf"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            Open PDF
                        </a>
                    </li>
                    <li className="resource-card">
                        <h2>The Potential Application of Mindset Theory to Surgical Education</h2>
                        <p>Short description of why this paper is useful (edit this sentence).</p>
                        <a
                            href="/papers/Coppersmith et al. - 2022 - The Potential Application of Mindset Theory to Surgical Education.pdf"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            Open PDF
                        </a>
                    </li>
                    <li className="resource-card">
                        <h2>Can Artificial Intelligence Coach Faculty to Utilize Growth Mindset Language A Qualitative Analysis</h2>
                        <p>Short description of why this paper is useful (edit this sentence).</p>
                        <a
                            href="/papers/Furey et al. - 2025 - Can Artificial Intelligence Coach Faculty to Utilize Growth Mindset Language A Qualitative Analysis.pdf"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            Open PDF
                        </a>
                    </li>
                </ul>
            </div>
        </main>
    );
}