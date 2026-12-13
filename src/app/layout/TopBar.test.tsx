import { act, fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeGameState, makeSeason } from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { SimulationBar } from './SimulationBar';
import { TopBar } from './TopBar';

describe('TopBar and SimulationBar', () => {
  const simulateWeeksMock = vi.fn();
  const startNextSeasonMock = vi.fn();

  beforeEach(() => {
    simulateWeeksMock.mockReset();
    startNextSeasonMock.mockReset();
    useCareerStore.setState({
      career: null,
      status: 'ready',
      simulationProgress: null,
      simulateWeeks: simulateWeeksMock,
      startNextSeason: startNextSeasonMock,
    });
  });

  it('keeps TopBar focused on season status, search, and world switcher without simulation controls', () => {
    const season = makeSeason({ currentWeek: 10, phase: 'regular' });
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      status: 'ready',
    });

    render(
      <BrowserRouter>
        <TopBar />
      </BrowserRouter>,
    );

    expect(screen.getByText(/2025\/26/i)).toBeInTheDocument();
    expect(screen.getByText(/Week 10/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /switch world/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /simulate/i })).not.toBeInTheDocument();
  });

  it('shows a spinner on Switch world while the world is being saved', async () => {
    const season = makeSeason({ currentWeek: 10, phase: 'regular' });
    let finishExit: () => void = () => undefined;
    const exitToCareerHub = vi.fn(() => new Promise<void>((resolve) => {
      finishExit = resolve;
    }));
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      status: 'ready',
      exitToCareerHub,
    });

    render(
      <BrowserRouter>
        <TopBar />
      </BrowserRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /switch world/i }));

    expect(screen.getByRole('button', { name: /switching/i })).toHaveAttribute('aria-busy', 'true');
    expect(exitToCareerHub).toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /create career/i })).not.toBeInTheDocument();

    await act(async () => {
      finishExit();
    });
  });

  it('shows the mid-season window status in the TopBar', () => {
    const season = makeSeason({ currentWeek: 17, phase: 'midseason', midseasonWeek: 2 });
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      status: 'ready',
    });

    render(
      <BrowserRouter>
        <TopBar />
      </BrowserRouter>,
    );

    expect(screen.getByText(/mid-season week 2\/4/i)).toBeInTheDocument();
    expect(screen.getByText(/transfer window/i)).toBeInTheDocument();
  });

  it('renders a transfer-week stepper during the mid-season window', () => {
    const season = makeSeason({ currentWeek: 17, phase: 'midseason', midseasonWeek: 1 });
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      status: 'ready',
    });

    render(<SimulationBar />);

    fireEvent.click(screen.getByRole('button', { name: /simulate transfer week/i }));
    expect(simulateWeeksMock).toHaveBeenCalledWith(1, false, false);
    expect(screen.queryByLabelText(/include off-season/i)).not.toBeInTheDocument();
  });

  it('renders weeks stepper & input in SimulationBar and simulates custom weeks (e.g. 3)', () => {
    const season = makeSeason({ currentWeek: 10, phase: 'regular' });
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      status: 'ready',
    });

    render(<SimulationBar />);

    const input = screen.getByLabelText(/^weeks$/i);
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue(1);

    fireEvent.click(screen.getByRole('button', { name: /increase weeks/i }));
    expect(input).toHaveValue(2);

    fireEvent.change(input, { target: { value: '3' } });
    expect(input).toHaveValue(3);

    const simulateBtn = screen.getByRole('button', { name: /simulate 3 weeks/i });
    fireEvent.click(simulateBtn);

    expect(simulateWeeksMock).toHaveBeenCalledWith(3, false, false);
  });

  it('calculates remaining regular weeks when clicking "Through week 34"', () => {
    const season = makeSeason({ currentWeek: 20, phase: 'regular' });
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      status: 'ready',
    });

    render(<SimulationBar />);

    const preset34 = screen.getByRole('button', { name: /through week 34/i });
    fireEvent.click(preset34);

    const input = screen.getByLabelText(/^weeks$/i);
    // 34 - 20 + 1 = 15
    expect(input).toHaveValue(15);

    // The preset simulates straight through to week 34, across the mid-season window
    fireEvent.click(screen.getByRole('button', { name: /simulate 15 weeks/i }));
    expect(simulateWeeksMock).toHaveBeenCalledWith(15, false, true);
  });

  it('calculates full season weeks and checks offseason checkbox when clicking "Full season"', () => {
    const season = makeSeason({ currentWeek: 20, phase: 'regular' });
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      status: 'ready',
    });

    render(<SimulationBar />);

    const presetFull = screen.getByRole('button', { name: /full season/i });
    fireEvent.click(presetFull);

    const input = screen.getByLabelText(/^weeks$/i);
    // (34 - 20 + 1) + 8 = 23
    expect(input).toHaveValue(23);

    const checkbox = screen.getByLabelText(/include off-season/i);
    expect(checkbox).toBeChecked();

    const simulateBtn = screen.getByRole('button', { name: /simulate 23 weeks/i });
    fireEvent.click(simulateBtn);

    expect(simulateWeeksMock).toHaveBeenCalledWith(23, true, true);
  });

  it('simulates into the mid-season window when clicking "To mid-season"', () => {
    const season = makeSeason({ currentWeek: 10, phase: 'regular' });
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      status: 'ready',
    });

    render(<SimulationBar />);

    fireEvent.click(screen.getByRole('button', { name: /to mid-season/i }));

    const input = screen.getByLabelText(/^weeks$/i);
    // 17 - 10 + 1 = 8 weeks to play week 17 and stop at the window
    expect(input).toHaveValue(8);

    fireEvent.click(screen.getByRole('button', { name: /simulate 8 weeks/i }));
    expect(simulateWeeksMock).toHaveBeenCalledWith(8, false, false);
  });

  it('shows progress label and progress bar when simulation is in progress', () => {
    const season = makeSeason({ currentWeek: 15, phase: 'regular' });
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      status: 'simulating',
      simulationProgress: {
        current: 5,
        total: 10,
        label: 'Week 16/34',
      },
    });

    render(<SimulationBar />);

    expect(screen.getByText(/Week 16\/34/i)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('shows "Start next season" button when off-season week is 8', () => {
    const season = makeSeason({ currentWeek: 34, phase: 'offseason', offseasonWeek: 8 });
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      status: 'ready',
    });

    render(<SimulationBar />);

    const startBtn = screen.getByRole('button', { name: /start next season/i });
    expect(startBtn).toBeInTheDocument();
    fireEvent.click(startBtn);
    expect(startNextSeasonMock).toHaveBeenCalled();
  });
});
