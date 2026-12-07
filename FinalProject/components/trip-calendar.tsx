'use client';
import { useState } from 'react';
import { dateFor, type Trip } from '../lib/planner';
import { calendarDays, datedTrips, shiftMonth } from '../lib/trip-calendar';

export default function TripCalendar({ trips, activeId, onSelect }: { trips: Trip[]; activeId?: string; onSelect: (id: string) => void }) {
  const dated = datedTrips(trips);
  const undated = trips.filter(trip => !dated.some(t => t.id === trip.id));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [month, setMonth] = useState(() => (dated.find(t => t.id === activeId)?.start ?? dated[0]?.start ?? today).slice(0, 7) + '-01');
  const selected = dated.find(t => t.id === activeId);
  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}T12:00:00Z`));
  const days = calendarDays(month, trips);
  return <section className="panel trip-calendar" aria-label="Trip calendar">
    <div className="section-title"><div><h2>Trip calendar</h2><p className="muted">See when you’ll be away. Select a trip to view its plan below. Dates follow Asia/Seoul.</p></div><div className="calendar-navigation"><button onClick={() => setMonth(today.slice(0, 7) + '-01')}>Today</button>{selected && <button onClick={() => setMonth(selected.start.slice(0, 7) + '-01')}>Show selected trip</button>}</div></div>
    <div className="calendar-month"><button aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>←</button><h3 aria-live="polite">{monthLabel}</h3><button aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>→</button></div>
    {!dated.length && <p className="muted">Add a start date to a trip below to see its dates on the calendar.</p>}
    <div className="calendar-grid" role="table" aria-label={monthLabel}>
      <div className="calendar-week" role="row">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <div className="calendar-weekday" role="columnheader" key={day}>{day}</div>)}</div>
      {Array.from({ length: 6 }, (_, week) => <div className="calendar-week" role="row" key={week}>{days.slice(week * 7, week * 7 + 7).map(day => <div className={`calendar-date${day.inMonth ? '' : ' calendar-outside'}`} role="cell" aria-label={day.date} key={day.date}>
        <time dateTime={day.date} aria-current={day.date === today ? 'date' : undefined}>{day.day}</time>
        {day.trips.map(t => <button className={`calendar-trip calendar-color-${trips.findIndex(trip => trip.id === t.id) % 3}`} key={t.id} title={t.title} aria-pressed={activeId === t.id} aria-label={`${t.title} on ${day.date}`} onClick={() => onSelect(t.id)}>{t.title}</button>)}
      </div>)}</div>)}
    </div>
    {dated.length > 0 && <ul className="calendar-trip-list" aria-label="Dated trips">{dated.map(t => <li key={t.id}><button aria-pressed={activeId === t.id} onClick={() => { onSelect(t.id); setMonth(t.start.slice(0, 7) + '-01'); }}><strong>{t.title}</strong><span>{t.start} – {dateFor(t.start, t.days - 1)}</span></button></li>)}</ul>}
    {undated.length > 0 && <div className="calendar-undated"><h3>Dates not set</h3><div className="chips">{undated.map(t => <button key={t.id} aria-pressed={activeId === t.id} onClick={() => onSelect(t.id)}>{t.title}</button>)}</div></div>}
  </section>;
}
