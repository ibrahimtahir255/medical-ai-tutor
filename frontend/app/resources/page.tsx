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
                        <p>This paper presents an innovative AI-powered tutoring system 
                            that helps Computer Science educators incorporate growth mindset 
                            language in their teaching. The tutor analyzes lectures, audio recordings, 
                            and written feedback using machine learning to detect and provide 
                            constructive suggestions for more encouraging, growth-oriented 
                            communication with students. The system demonstrates how recommender 
                            algorithms can be adapted to promote inclusive, supportive teaching practices 
                            at scale.
                        </p>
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
                        <p>This medical education study demonstrates that AI writing tools can successfully
                            transform fixed mindset feedback into growth mindset language for medical 
                            trainees. Using Google Chrome's generative AI feature, researchers converted 
                            feedback statements with 94.4% accuracy, creating natural-sounding suggestions
                            that faculty can use to improve the psychological impact of their evaluations.
                            The findings prove AI can be a practical, accessible aid for educators seeking 
                            to foster a culture of learning and resilience among medical students and 
                            residents.</p>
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
                        <p>This perspective paper examines how mindset theory, the belief that abilities 
                            can be developed through effort, might improve surgical training outcomes. 
                            While mindset theory has gained prominence in K-12 and general education, 
                            evidence in surgical education remains limited. The authors review existing 
                            research across psychology and health professions to explore how growth 
                            mindset concepts could enhance both cognitive and technical learning in 
                            surgery, particularly for at-risk learners. The paper calls for more rigorous 
                            research to understand whether mindset interventions truly benefit surgical 
                            residents and trainees.
                        </p>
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