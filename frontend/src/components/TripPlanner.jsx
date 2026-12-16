import { useState } from 'react';
import { motion as Motion, AnimatePresence } from 'framer-motion';
import { SendFilled } from '@carbon/icons-react';
import './TripPlanner.css';

const TRAVEL_STYLES = [
    { id: 'budget', label: 'Budget', icon: '💰', desc: 'Hostels & street food', color: '#10b981' },
    { id: 'moderate', label: 'Moderate', icon: '🏨', desc: 'Comfortable stays', color: '#4f46e5' },
    { id: 'luxury', label: 'Luxury', icon: '✨', desc: 'Premium experiences', color: '#d97706' },
];

const INTERESTS = [
    { id: 'food', label: 'Food', icon: '🍜' },
    { id: 'adventure', label: 'Adventure', icon: '🏔️' },
    { id: 'culture', label: 'Culture', icon: '🏛️' },
    { id: 'nightlife', label: 'Nightlife', icon: '🌃' },
    { id: 'shopping', label: 'Shopping', icon: '🛍️' },
    { id: 'nature', label: 'Nature', icon: '🌿' },
    { id: 'religious', label: 'Religious', icon: '🕌' },
    { id: 'photography', label: 'Photography', icon: '📸' },
    { id: 'relaxation', label: 'Relaxation', icon: '🧘' },
    { id: 'history', label: 'History', icon: '📜' },
];

const MILESTONES = [
    { id: 'route', label: 'Route' },
    { id: 'dates', label: 'Dates' },
    { id: 'budget', label: 'Budget' },
    { id: 'vibe', label: 'Vibe' },
];

const TripPlanner = ({ onFlightsFound }) => {
    const [formData, setFormData] = useState({
        originCity: '',
        destinations: [''],
        days: 3,
        start_date: '',
        budget: '',
        travelers: 1,
        travel_style: 'moderate',
        interests: [],
    });
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');

    const updateField = (field, value) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const toggleInterest = (id) => {
        setFormData(prev => ({
            ...prev,
            interests: prev.interests.includes(id)
                ? prev.interests.filter(i => i !== id)
                : [...prev.interests, id],
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const validDestinations = formData.destinations.filter(d => d.trim());
        if (validDestinations.length === 0) {
            setError('Please enter at least one destination (e.g., Paris, Tokyo)');
            return;
        }
        setError('');
        setIsLoading(true);
        const payload = {
            ...formData,
            destinations: validDestinations,
            budget: Number(formData.budget) || 0,
        };

        try {
            const response = await fetch('/api/flights/search', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                throw new Error(errData.error || 'Failed to search flights');
            }

            const result = await response.json();
            if (onFlightsFound) {
                onFlightsFound(result.flights || [], payload);
            }
        } catch (err) {
            // Flight search is optional: always continue to itinerary generation.
            console.warn('Flight search unavailable; continuing without flight prices.', err);
            onFlightsFound?.([], payload);
        } finally {
            setIsLoading(false);
        }
    };

    const previewDestinations = formData.destinations.map((destination) => destination.trim()).filter(Boolean);
    const selectedStyle = TRAVEL_STYLES.find((style) => style.id === formData.travel_style);
    const selectedInterests = INTERESTS.filter((interest) => formData.interests.includes(interest.id));
    const today = new Date();
    const minStartDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const formattedStartDate = formData.start_date
        ? new Date(`${formData.start_date}T00:00:00`).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        })
        : 'Pick your dates';

    const milestoneComplete = [
        previewDestinations.length > 0,
        Boolean(formData.start_date) && formData.days > 0,
        Boolean(formData.budget) && formData.travelers > 0,
        Boolean(formData.travel_style),
    ];
    const completedSteps = milestoneComplete.filter(Boolean).length;

    // Component animations
    const containerVariants = {
        hidden: { opacity: 0, scale: 0.95 },
        visible: { opacity: 1, scale: 1, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } }
    };

    return (
        <div className="planner-page">
            {/* Decorative background elements */}
            <div className="planner-bg">
                <div className="bg-orb bg-orb-1"></div>
                <div className="bg-orb bg-orb-2"></div>
                <div className="bg-orb bg-orb-3"></div>
                <div className="bg-grid"></div>
            </div>

            <Motion.div 
                className="planner-container"
                variants={containerVariants}
                initial="hidden"
                animate="visible"
            >
                {/* Header */}
                <div className="planner-header">
                    <Motion.div className="header-badge" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
                        <span className="badge-sparkle">✦</span> Your personal trip lab
                    </Motion.div>
                    <h1>Make room for <span className="gradient-text">somewhere new.</span></h1>
                    <p>Set the vibe. We’ll handle the details. Your next great story starts with a few choices.</p>
                </div>

                {/* Progress */}
                <div className="planner-progress">
                    <div className="progress-meta">
                        <span className="progress-kicker">Trip blueprint</span>
                        <span className="progress-label"><strong>{completedSteps}</strong> / 4 signals locked</span>
                    </div>
                    <div
                        className="progress-bar-track"
                        role="progressbar"
                        aria-label="Trip details completed"
                        aria-valuemin={0}
                        aria-valuemax={4}
                        aria-valuenow={completedSteps}
                    >
                        <div
                            className="progress-bar-fill"
                            style={{ width: `${(completedSteps / 4) * 100}%` }}
                        ></div>
                    </div>
                    <div className="progress-milestones" aria-hidden="true">
                        {MILESTONES.map((milestone, index) => (
                            <span
                                key={milestone.id}
                                className={milestoneComplete[index] ? 'complete' : ''}
                            >
                                <span>{milestoneComplete[index] ? '✓' : `0${index + 1}`}</span>
                                {milestone.label}
                            </span>
                        ))}
                    </div>
                </div>

                <div className="planner-layout">
                    {/* Form Card */}
                    <div className="planner-card">
                        <div className="planner-card-topbar">
                            <span>BUILD YOUR ITINERARY</span>
                            <span className="live-preview-label"><i /> Live preview</span>
                        </div>
                        <form onSubmit={handleSubmit}>

                        {/* Step 1: Journey Details */}
                        <div className="form-step">
                            <div className="step-header">
                                <div className={`step-number ${previewDestinations.length ? 'step-number--complete' : ''}`}>01</div>
                                <div>
                                    <h3>Pick your places</h3>
                                    <p>Give this adventure a starting point and a destination.</p>
                                </div>
                            </div>
                            
                            <div className="form-group">
                                <label htmlFor="originCity">Starting from <span className="field-optional">OPTIONAL</span></label>
                                <input
                                    type="text"
                                    id="originCity"
                                    className="glass-input"
                                    placeholder="Your home city or nearest airport"
                                    value={formData.originCity}
                                    onChange={(e) => updateField('originCity', e.target.value)}
                                />
                            </div>

                            <div className="form-group">
                                <label htmlFor="destination-0">Where to? <span className="field-required">REQUIRED</span></label>
                                {formData.destinations.map((dest, index) => (
                                    <div key={index} className="destination-row">
                                        <span className="destination-index">{String(index + 1).padStart(2, '0')}</span>
                                        <input
                                            type="text"
                                            id={`destination-${index}`}
                                            className={`glass-input ${index === 0 && !!error && !formData.destinations.some(d => d.trim()) ? 'invalid' : ''}`}
                                            placeholder={index === 0 ? "e.g. Tokyo, Paris, Bali..." : "Add a city to your route"}
                                            value={dest}
                                            onChange={(e) => {
                                                const newDests = [...formData.destinations];
                                                newDests[index] = e.target.value;
                                                updateField('destinations', newDests);
                                            }}
                                            aria-label={`Destination ${index + 1}`}
                                            aria-invalid={index === 0 && !!error && !previewDestinations.length}
                                        />
                                        {formData.destinations.length > 1 && (
                                            <button
                                                type="button"
                                                className="dest-remove-btn"
                                                aria-label={`Remove destination ${index + 1}`}
                                                onClick={() => {
                                                    const newDests = formData.destinations.filter((_, i) => i !== index);
                                                    updateField('destinations', newDests);
                                                }}
                                            >
                                                ✕
                                            </button>
                                        )}
                                    </div>
                                ))}
                                <button
                                    type="button"
                                    className="add-dest-btn"
                                    onClick={() => updateField('destinations', [...formData.destinations, ''])}
                                >
                                    + Add another stop
                                </button>
                            </div>
                        </div>

                        <div className="form-divider"></div>

                        {/* Step 2: Schedule */}
                        <div className="form-step">
                            <div className="step-header">
                                <div className={`step-number ${formData.start_date && formData.days > 0 ? 'step-number--complete' : ''}`}>02</div>
                                <div>
                                    <h3>Choose your timing</h3>
                                    <p>Pick a start date and how long you want to disappear for.</p>
                                </div>
                            </div>
                            <div className="form-row">
                                <div className="form-group form-field">
                                    <label htmlFor="start_date">Departure Date</label>
                                    <input
                                        type="date"
                                        id="start_date"
                                        className="glass-input"
                                        min={minStartDate}
                                        value={formData.start_date}
                                        onChange={(e) => updateField('start_date', e.target.value)}
                                        required
                                    />
                                </div>
                                <div className="form-group form-field">
                                    <label htmlFor="days">Duration (Days)</label>
                                    <input
                                        type="number"
                                        id="days"
                                        className="glass-input"
                                        min="1"
                                        max="60"
                                        required
                                        value={formData.days}
                                        onChange={(e) => updateField('days', parseInt(e.target.value) || '')}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="form-divider"></div>

                        {/* Step 3: Budget & Travelers */}
                        <div className="form-step">
                            <div className="step-header">
                                <div className={`step-number ${formData.budget && formData.travelers > 0 ? 'step-number--complete' : ''}`}>03</div>
                                <div>
                                    <h3>Set your trip energy</h3>
                                    <p>Give us a budget and tell us who’s coming along.</p>
                                </div>
                            </div>
                            <div className="form-row">
                                <div className="form-group form-field" style={{ flex: 1.5 }}>
                                    <label htmlFor="budget">Total Trip Budget (₹)</label>
                                    <input
                                        type="number"
                                        id="budget"
                                        className="glass-input"
                                        min="0"
                                        step="500"
                                        placeholder="e.g. 50,000"
                                        value={formData.budget}
                                        onChange={(e) => updateField('budget', e.target.value)}
                                    />
                                </div>
                                <div className="form-group form-field traveler-field">
                                    <label htmlFor="travelers">Travelers</label>
                                    <input
                                        type="number"
                                        id="travelers"
                                        className="glass-input"
                                        min="1"
                                        max="20"
                                        required
                                        value={formData.travelers}
                                        onChange={(e) => updateField('travelers', parseInt(e.target.value) || 1)}
                                    />
                                </div>
                            </div>
                            {formData.budget && formData.travelers > 0 && formData.days > 0 && (
                                <Motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="budget-hint">
                                    <span>💡</span> Approx. ₹{Math.round(Number(formData.budget) / formData.travelers / formData.days).toLocaleString('en-IN')} per person / day
                                </Motion.div>
                            )}
                        </div>

                        <div className="form-divider"></div>

                        {/* Step 4: Travel Style */}
                        <div className="form-step">
                            <div className="step-header">
                                <div className={`step-number ${formData.travel_style ? 'step-number--complete' : ''}`}>04</div>
                                <div>
                                    <h3>Pick your travel vibe</h3>
                                    <p>How do you want this trip to feel?</p>
                                </div>
                            </div>
                            <div className="style-cards">
                                {TRAVEL_STYLES.map(style => (
                                    <button
                                        key={style.id}
                                        type="button"
                                        className={`style-card ${formData.travel_style === style.id ? 'active' : ''}`}
                                        style={{ '--style-accent': style.color }}
                                        onClick={() => updateField('travel_style', style.id)}
                                        aria-pressed={formData.travel_style === style.id}
                                    >
                                        <div className="style-check">
                                            {formData.travel_style === style.id && <span>✓</span>}
                                        </div>
                                        <span className="style-icon">{style.icon}</span>
                                        <span className="style-label">{style.label}</span>
                                        <span className="style-desc">{style.desc}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="form-divider"></div>

                        {/* Step 5: Interests */}
                        <div className="form-step">
                            <div className="step-header">
                                <div className="step-number">★</div>
                                <div>
                                    <h3>Add your side quests</h3>
                                    <p>Choose the things you’d cross town for. Totally optional.</p>
                                </div>
                            </div>
                            <div className="interest-chips">
                                {INTERESTS.map(interest => (
                                    <button
                                        key={interest.id}
                                        type="button"
                                        className={`interest-chip ${formData.interests.includes(interest.id) ? 'active' : ''}`}
                                        onClick={() => toggleInterest(interest.id)}
                                        aria-pressed={formData.interests.includes(interest.id)}
                                    >
                                        <span className="chip-icon">{interest.icon}</span>
                                        <span>{interest.label}</span>
                                        {formData.interests.includes(interest.id) && (
                                            <span className="chip-check">✓</span>
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Error */}
                        <AnimatePresence>
                            {error && (
                                <Motion.div 
                                    className="form-error"
                                    role="alert"
                                    initial={{ opacity: 0, height: 0, marginTop: 0 }}
                                    animate={{ opacity: 1, height: 'auto', marginTop: '1.5rem' }}
                                    exit={{ opacity: 0, height: 0, marginTop: 0 }}
                                >
                                    <span style={{ fontSize: '1.2rem' }}>⚠️</span> {error}
                                </Motion.div>
                            )}
                        </AnimatePresence>

                        {/* Submit */}
                        <div className="submit-area">
                            {isLoading ? (
                                <Motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="loading-container">
                                    <div className="loading-spinner"></div>
                                    <div className="loading-text">
                                        <strong>Crunching Flight Routes & Intel...</strong>
                                        <p>Finding the best routes for your adventure</p>
                                    </div>
                                </Motion.div>
                            ) : (
                                <>
                                    <button
                                        type="submit"
                                        className="submit-btn"
                                        disabled={!formData.destinations.some(d => d.trim())}
                                    >
                                        Build my trip <SendFilled size={20} />
                                    </button>
                                    <p className="submit-hint">Your custom itinerary is one click away</p>
                                </>
                            )}
                        </div>
                        </form>
                    </div>

                    <aside className="trip-preview" aria-label="Live trip preview">
                        <div className="preview-orbit preview-orbit--one" />
                        <div className="preview-orbit preview-orbit--two" />
                        <div className="preview-card-top">
                            <span className="preview-card-kicker"><span>✦</span> YOUR TRIP, TAKING SHAPE</span>
                            <span className="preview-live-dot" />
                        </div>
                        <div className="preview-destination">
                            <span className="preview-eyebrow">NEXT STOP</span>
                            <h2>{previewDestinations[0] || 'Somewhere amazing'}</h2>
                            {previewDestinations.length > 1 && (
                                <p className="preview-multicity">
                                    + {previewDestinations.length - 1} more stop{previewDestinations.length > 2 ? 's' : ''}
                                </p>
                            )}
                        </div>
                        <div className="preview-route" role="group" aria-label="Selected route">
                            {previewDestinations.length ? previewDestinations.map((place, index) => (
                                <div className="preview-route-stop" key={`${place}-${index}`}>
                                    <span className="preview-route-node">{index + 1}</span>
                                    <span>{place}</span>
                                </div>
                            )) : (
                                <div className="preview-route-empty">Your route will appear here</div>
                            )}
                        </div>
                        <div className="preview-stats">
                            <div className="preview-stat">
                                <span className="preview-stat-icon">◷</span>
                                <span className="preview-stat-label">WHEN</span>
                                <strong>{formattedStartDate}</strong>
                            </div>
                            <div className="preview-stat">
                                <span className="preview-stat-icon">✈</span>
                                <span className="preview-stat-label">HOW LONG</span>
                                <strong>{formData.days || 0} days</strong>
                            </div>
                            <div className="preview-stat">
                                <span className="preview-stat-icon">👥</span>
                                <span className="preview-stat-label">YOUR CREW</span>
                                <strong>{formData.travelers} traveler{formData.travelers !== 1 ? 's' : ''}</strong>
                            </div>
                            <div className="preview-stat">
                                <span className="preview-stat-icon">₹</span>
                                <span className="preview-stat-label">BUDGET / DAY</span>
                                <strong>
                                    {formData.budget && formData.days > 0
                                        ? `₹${Math.round(Number(formData.budget) / formData.days).toLocaleString('en-IN')}`
                                        : 'Not set'}
                                </strong>
                            </div>
                        </div>
                        <div className="preview-vibe">
                            <span className="preview-stat-label">THE VIBE</span>
                            <strong>{selectedStyle?.icon} {selectedStyle?.label || 'Choose your style'}</strong>
                            <span>{selectedStyle?.desc || 'Your pace, your rules.'}</span>
                        </div>
                        <div className="preview-interests">
                            <span className="preview-stat-label">SIDE QUESTS</span>
                            {selectedInterests.length ? (
                                <div className="preview-interest-list">
                                    {selectedInterests.slice(0, 4).map((interest) => (
                                        <span key={interest.id}>{interest.icon} {interest.label}</span>
                                    ))}
                                    {selectedInterests.length > 4 && <span>+{selectedInterests.length - 4}</span>}
                                </div>
                            ) : (
                                <span className="preview-empty">Pick a few interests to personalize your plan.</span>
                            )}
                        </div>
                        <div className="preview-card-footer">
                            <span>✧</span> Made for the way you travel
                        </div>
                    </aside>
                </div>
            </Motion.div>
        </div>
    );
};

export default TripPlanner;
