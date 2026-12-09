import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const cardRows = [{ id: '1', fusha_sentence: 'فَتَحَ النّافِذَةَ لِيَدْخُلَ الهَواءُ.', fusha_sentence_en: 'He opened the window.' }];
const dailyRows = [{ id: '9', day: '2026-12-01', english: 'A long one.', answer_key: { model_answer: 'ذَهَبَ الوَلَدُ إلى المَدْرَسَةِ.' } }];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        not: () => Promise.resolve({ data: table === 'flashcards' ? cardRows : [] }),
        lte: () => Promise.resolve({ data: table === 'translation_challenges' ? dailyRows : [] }),
      }),
    }),
  },
}));
vi.mock('@/components/SpeakButton', () => ({ default: () => null, speakArabic: () => {} }));

import VowelingDrill from './VowelingDrill';

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(Math, 'random').mockReturnValue(0.99);
});

describe('VowelingDrill', () => {
  it('counts the sentences from each source and starts', async () => {
    render(<VowelingDrill onBack={() => {}} />);
    await waitFor(() => expect(screen.getByText('1 example sentences')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Daily challenge answers'));
    fireEvent.click(screen.getByText('Endings only'));
    fireEvent.click(screen.getByRole('button', { name: /Start · 1 sentences/ }));
    expect(screen.getByText('He opened the window.')).toBeInTheDocument();
    // Endings only: four words, four endings, filled in turn.
    for (const v of ['fatha', 'fatha', 'fatha', 'damma']) fireEvent.click(screen.getByRole('button', { name: v }));
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByText('Every mark right.')).toBeInTheDocument();
  });

  it('shows the written sentence when a mark is wrong', async () => {
    render(<VowelingDrill onBack={() => {}} />);
    await waitFor(() => expect(screen.getByText('1 example sentences')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Daily challenge answers'));
    fireEvent.click(screen.getByText('Endings only'));
    fireEvent.click(screen.getByRole('button', { name: /Start/ }));
    for (const v of ['fatha', 'kasra', 'fatha', 'damma']) fireEvent.click(screen.getByRole('button', { name: v }));
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByText(/3 of 4 right/)).toBeInTheDocument();
  });
});
