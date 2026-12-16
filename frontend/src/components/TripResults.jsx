import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckmarkFilled, Favorite, Map, Printer, Renew, StarFilled, Time } from '@carbon/icons-react';
import { motion as Motion } from 'framer-motion';
import WeatherWidget from './WeatherWidget';
import TripMap from './TripMap';
import './TripResults.css';

const currency = (value) => `₹${Math.round(Number(value) || 0).toLocaleString('en-IN')}`;
const toActivity = (activity, index, day) => ({
    id: activity.id || `${day}-${index}`,
    time: activity.time || '',
    title: activity.title || activity.name || activity.activity || `Stop ${index + 1}`,
    description: activity.description || activity.details || '',
    location: activity.location || activity.title || activity.name || '',
    destination: activity.destination || activity.city || '',
    category: activity.category || 'Experience',
    estimated_cost: Number(activity.estimated_cost ?? activity.cost ?? 0) || 0,
    duration: activity.duration || '',
    tip: activity.tip || '',
});

function fromLegacyText(text, dayCount) {
    const matches = [...(text || '').matchAll(/(?:^|\n)\s*(?:#+\s*|\*\*)?Day\s+(\d+)\s*[:\-–—]?([^\n]*)/gi)];
    const blocks = matches.map((match, index) => {
        const end = matches[index + 1]?.index ?? text.length;
        const body = text.slice(match.index + match[0].length, end);
        const activities = body.split('\n').filter((line) => /^\s*(?:[-•*]|\d+[.)])\s+/.test(line) && !/^\s*(?:[-•*]|\d+[.)])\s*(tip|note)/i.test(line))
            .map((line, activityIndex) => {
                const clean = line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').replace(/\*\*/g, '').trim();
                const time = clean.match(/^(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)/i)?.[1] || '';
                const cost = clean.match(/₹\s*([\d,]+)/)?.[1]?.replaceAll(',', '') || 0;
                const title = clean.replace(/^\d{1,2}(?::\d{2})?\s*(?:AM|PM)?\s*[–—-]?\s*/i, '').replace(/\s*\(?₹\s*[\d,]+[^)]*\)?/g, '').trim();
                return toActivity({ time, title, location: title, estimated_cost: cost }, activityIndex, Number(match[1]));
            });
        const headingTitle = match[2].replace(/[*#]/g, '').trim().replace(/^[:–—-]\s*/, '');
        if (!activities.length && headingTitle && !/^(itinerary|plan|overview)$/i.test(headingTitle)) {
            activities.push(toActivity({ title: headingTitle, description: 'Planned activity from your trip itinerary' }, 0, Number(match[1])));
        }
        return { day: Number(match[1]), title: headingTitle || `Day ${match[1]}`, activities };
    });
    if (blocks.length) return blocks;
    const lines = (text || '').split('\n').map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').replace(/[*#`]/g, '').trim()).filter((line) => line && !/^```|^\{|^\[|^"?(?:days|activities|highlights)"?\s*:/i.test(line) && !/^day\s+\d+/i.test(line));
    return [{ day: 1, title: 'Your itinerary', activities: lines.map((line, i) => toActivity({ title: line, description: 'Planned activity from your trip itinerary' }, i, 1)) }];
}

function normalizeDays(results, expectedDays) {
    const structured = results?.itinerary_days || results?.days_plan || results?.structured_itinerary;
    const hasStructuredStops = Array.isArray(structured) && structured.some((day) => (day.activities || day.stops || []).length > 0 || ['morning', 'afternoon', 'evening'].some((period) => Array.isArray(day[period]) ? day[period].length > 0 : Boolean(day[period])));
    const source = hasStructuredStops ? structured : fromLegacyText(results?.itinerary, expectedDays);
    return source.map((day, index) => ({
        day: Number(day.day || day.day_number || index + 1),
        title: day.title || day.theme || `Day ${index + 1}`,
        summary: day.summary || '',
        activities: (day.activities || day.stops || ['morning', 'afternoon', 'evening'].flatMap((period) => (Array.isArray(day[period]) ? day[period] : day[period] ? [day[period]] : []).map((activity) => typeof activity === 'string' ? { title: activity, time: period } : { ...activity, time: activity.time || period }))).map((activity, activityIndex) => toActivity(activity, activityIndex, day.day || index + 1)),
    }));
}

function activityIcon(category = '') {
    const value = category.toLowerCase();
    if (/food|meal|dining/.test(value)) return 'Dining';
    if (/transport|transfer/.test(value)) return 'Transfer';
    if (/stay|hotel/.test(value)) return 'Stay';
    return 'Experience';
}

export default function TripResults({ tripData = {}, tripResults = {}, onPlanAnother }) {
    const destinations = tripData.destinations || (tripData.destination ? [tripData.destination] : []);
    const destination = destinations[0] || 'Your destination';
    const generatedDays = useMemo(() => normalizeDays(tripResults, Number(tripData.days) || 1), [tripResults, tripData.days]);
    const [dayOverrides, setDayOverrides] = useState({});
    const days = useMemo(() => generatedDays.map((day) => dayOverrides[day.day] ? { ...day, activities: dayOverrides[day.day] } : day), [generatedDays, dayOverrides]);
    const [activeDay, setActiveDay] = useState(days[0]?.day || 1);
    const [selectedActivity, setSelectedActivity] = useState('');
    const [visited, setVisited] = useState(() => {
        try { return JSON.parse(localStorage.getItem('planit_visited') || '{}'); } catch { return {}; }
    });
    const [saved, setSaved] = useState(() => {
        try { return JSON.parse(localStorage.getItem('planit_saved') || '{}'); } catch { return {}; }
    });
    const [alternativeFor, setAlternativeFor] = useState('');
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');
    const active = days.find((day) => day.day === activeDay) || days[0];
    const allActivities = useMemo(() => days.flatMap((day) => day.activities.map((activity) => ({ ...activity, day: day.day }))), [days]);
    const totalEstimate = Number(tripResults?.budget?.estimated_total ?? allActivities.reduce((sum, activity) => sum + activity.estimated_cost, 0));
    const totalBudget = Number(tripData.budget) || 0;
    const spentEstimate = allActivities.reduce((sum, activity) => sum + activity.estimated_cost, 0);
    const completion = allActivities.length ? Math.round(allActivities.filter((activity) => visited[activity.id]).length / allActivities.length * 100) : 0;
    const mapLocations = useMemo(() => allActivities.filter((activity) => activity.location).map((activity) => ({ name: activity.location, destination: activity.destination, day: activity.day })), [allActivities]);
    const activeMapLocations = useMemo(() => mapLocations.filter((location) => location.day === activeDay), [mapLocations, activeDay]);
    const activeDestination = active?.activities.find((activity) => activity.id === selectedActivity)?.destination || active?.activities[0]?.destination || destination;

    useEffect(() => { localStorage.setItem('planit_visited', JSON.stringify(visited)); }, [visited]);
    useEffect(() => { localStorage.setItem('planit_saved', JSON.stringify(saved)); }, [saved]);
    useEffect(() => { if (!active?.activities.some((activity) => activity.id === selectedActivity)) setSelectedActivity(''); }, [activeDay, active, selectedActivity]);

    const toggle = (setter, key) => setter((previous) => ({ ...previous, [key]: !previous[key] }));
    const selectMapStop = (stop) => {
        setActiveDay(stop.day);
        const activity = days.find((day) => day.day === stop.day)?.activities.find((item) => item.location === stop.name);
        setSelectedActivity(activity?.id || '');
    };
    const requestAlternative = async (activity) => {
        setAlternativeFor(activity.id); setError(''); setNotice('');
        try {
            const response = await fetch('/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...tripData, destinations, revision_request: { day: activeDay, exclude_activity: activity.title } }) });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Could not suggest an alternative.');
            const replacement = data.alternative || data.itinerary_days?.[0]?.activities?.[0];
            if (!replacement) throw new Error('No suitable alternative was returned.');
            const normalized = toActivity(replacement, 0, activeDay);
            setDayOverrides((previous) => ({ ...previous, [activeDay]: (previous[activeDay] || active?.activities || []).map((item) => item.id === activity.id ? { ...normalized, id: activity.id } : item) }));
            setSelectedActivity(activity.id);
            setNotice(`Updated Day ${activeDay}: “${activity.title}” replaced with “${normalized.title}”.`);
        } catch (e) { setError(e.message); }
        finally { setAlternativeFor(''); }
    };

    const dateLabel = tripData.start_date ? new Date(`${tripData.start_date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Dates flexible';

    return (
        <div className="trip-workspace">
            <div className="trip-workspace__topline">
                <button className="back-link" type="button" onClick={onPlanAnother}><ArrowLeft size={16} /> Edit trip details</button>
                <div className="workspace-actions"><button type="button" className="secondary-action" onClick={() => window.print()}><Printer size={16} /> Print plan</button><button type="button" className="primary-action" onClick={onPlanAnother}><Renew size={16} /> Plan another trip</button></div>
            </div>

            <header className="trip-overview">
                <div><div className="eyebrow">YOUR TRAVEL PLAN</div><h1>{destinations.join('  →  ') || destination}</h1><p>A practical day-by-day itinerary, ready to explore and adjust.</p></div>
                <div className="trip-facts"><span><Time size={16} /> {tripData.days || days.length} days</span><span>{dateLabel}</span><span>{tripData.travelers || 1} traveler{Number(tripData.travelers) === 1 ? '' : 's'}</span><span>{tripData.travel_style || 'Moderate'} style</span></div>
            </header>

            <section className="trip-summary" aria-label="Trip summary">
                <article><span>TRIP BUDGET</span><strong>{totalBudget ? currency(totalBudget) : 'Not set'}</strong><small>{totalBudget && totalEstimate ? `${currency(totalEstimate)} listed estimate` : 'Set a budget to track fit'}</small></article>
                <article><span>ESTIMATED ACTIVITIES</span><strong>{spentEstimate ? currency(spentEstimate) : 'Not estimated'}</strong><small>Listed activity estimates · verify before booking</small></article>
                <article><span>PLACES TO EXPLORE</span><strong>{allActivities.length}</strong><small>Across {days.length} planned days</small></article>
                <article><span>TRIP PROGRESS</span><strong>{completion}%</strong><small>{allActivities.filter((activity) => visited[activity.id]).length} of {allActivities.length} stops completed</small></article>
            </section>

            {(error || notice || tripResults?.budget_check?.message) && <div className={`plan-notice ${error ? 'plan-notice--error' : ''}`} role="status">{error || notice || tripResults.budget_check.message}</div>}

            <div className="trip-content-grid">
                <section className="itinerary-panel">
                    <div className="panel-heading"><div><div className="eyebrow">YOUR SCHEDULE</div><h2>Day-by-day itinerary</h2></div><span className="itinerary-count">{days.length} DAYS</span></div>
                    <nav className="day-selector" aria-label="Choose itinerary day">
                        {days.map((day) => <button key={day.day} type="button" onClick={() => setActiveDay(day.day)} className={day.day === activeDay ? 'active' : ''} aria-pressed={day.day === activeDay}><span>DAY {day.day}</span><strong>{day.title}</strong><small>{day.activities.length} stops</small></button>)}
                    </nav>
                    {active && <Motion.div key={active.day} className="day-detail" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                        <div className="day-heading"><div><span className="day-label">DAY {active.day}</span><h3>{active.title}</h3>{active.summary && <p>{active.summary}</p>}</div><span className="day-total">{active.activities.length} stops</span></div>
                        <div className="activity-list">
                            {active.activities.length ? active.activities.map((activity, index) => <article key={activity.id} className={`activity-card ${selectedActivity === activity.id ? 'activity-card--selected' : ''}`} onMouseEnter={() => setSelectedActivity(activity.id)}>
                                <div className="activity-time"><span>{activity.time || `${String(9 + index * 2).padStart(2, '0')}:00`}</span><i /></div>
                                <button type="button" className="activity-main" onClick={() => setSelectedActivity(activity.id)} aria-pressed={selectedActivity === activity.id}><span className="activity-category">{activityIcon(activity.category)}</span><span className="activity-copy"><strong>{activity.title}</strong>{activity.description && <small>{activity.description}</small>}{activity.duration && <small>{activity.duration}</small>}</span><span className="activity-cost">{activity.estimated_cost ? currency(activity.estimated_cost) : 'Cost varies'}</span></button>
                                {activity.tip && <p className="activity-tip">Tip · {activity.tip}</p>}
                                <div className="activity-controls"><button type="button" className={visited[activity.id] ? 'control-active' : ''} onClick={() => toggle(setVisited, activity.id)}><CheckmarkFilled size={15} /> {visited[activity.id] ? 'Visited' : 'Mark visited'}</button><button type="button" className={saved[activity.id] ? 'control-active' : ''} onClick={() => toggle(setSaved, activity.id)}><Favorite size={15} /> {saved[activity.id] ? 'Saved' : 'Save stop'}</button><button type="button" disabled={alternativeFor === activity.id} onClick={() => requestAlternative(activity)}><Renew size={15} /> {alternativeFor === activity.id ? 'Finding…' : 'Alternative'}</button><a href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(`${activity.location || activity.title}, ${destination}`)}`} target="_blank" rel="noreferrer"><Map size={15} /> Open map</a></div>
                            </article>) : <div className="empty-day"><strong>Plan details</strong><pre>{tripResults?.itinerary || 'The planner returned no activity details. Please regenerate the itinerary.'}</pre></div>}
                        </div>
                    </Motion.div>}
                </section>

                <aside className="trip-side-panel">
                    <section className="side-card map-card"><div className="side-card-heading"><div><div className="eyebrow">EXPLORE THE ROUTE</div><h2>Trip map</h2></div><span><Map size={16} /> {mapLocations.length} stops</span></div><div className="interactive-map"><TripMap destination={activeDestination} locations={activeMapLocations} selectedLocation={active?.activities.find((activity) => activity.id === selectedActivity)?.location} onSelectLocation={selectMapStop} /></div><div className="map-caption">Showing Day {activeDay} · Select a stop to focus it on the map</div></section>
                    <section className="side-card"><WeatherWidget destination={destination} /></section>
                    <section className="side-card budget-card"><div className="eyebrow">BUDGET SNAPSHOT</div><h2>Estimated spend</h2><div className="budget-line"><span>Activity costs</span><strong>{spentEstimate ? currency(spentEstimate) : 'Not estimated'}</strong></div><div className="budget-line"><span>Your trip budget</span><strong>{totalBudget ? currency(totalBudget) : 'Not set'}</strong></div>{totalBudget > 0 && <div className="budget-meter"><span style={{ width: `${Math.min(100, spentEstimate / totalBudget * 100)}%` }} /></div>}<p>Costs cover listed activities only; lodging and travel may be extra. Confirm prices and availability before booking.</p></section>
                    {tripResults?.highlights?.length > 0 && <section className="side-card highlights-card"><div className="eyebrow">PLAN HIGHLIGHTS</div><h2>Why this trip fits</h2>{tripResults.highlights.map((highlight, index) => <p key={index}><StarFilled size={15} /> {highlight}</p>)}</section>}
                </aside>
            </div>
        </div>
    );
}
