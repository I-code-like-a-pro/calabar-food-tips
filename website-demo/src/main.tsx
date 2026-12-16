import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { FoodCard } from './FoodCard.tsx';
import { DemoForm } from './DemoForm.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className="demo-intro">
      <h1>Book a demo</h1>
      <p className="lead">Fill in your name and phone number. We will message you on WhatsApp and show you how Cort works.</p>
      <FoodCard />
    </div>
    <DemoForm />
  </StrictMode>,
);
