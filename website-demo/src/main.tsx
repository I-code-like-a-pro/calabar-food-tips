import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { FoodCard } from './FoodCard.tsx';
import { DemoForm } from './DemoForm.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className="demo-intro">
      <h1>Book a demo</h1>
      <p className="lead">Fill in your name and WhatsApp number. Cort will message you straight away, then send you one free food tip every week.</p>
      <FoodCard />
    </div>
    <DemoForm />
  </StrictMode>,
);
