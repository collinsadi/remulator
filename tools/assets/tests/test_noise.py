"""Noise that is the same wherever it is worked out, smooth where it should be, and without a pattern of its lattice."""

import numpy as np

from remulator_assets import noise


def scattered(count: int = 20000, seed: int = 1, span: float = 0.3) -> np.ndarray:
    return np.random.default_rng(seed).uniform(-span, span, size=(count, 3))


def test_the_same_place_and_seed_give_the_same_number_and_another_seed_another():
    points = scattered()
    once = noise.smooth(points, 0.01, 7)
    assert np.array_equal(once, noise.smooth(points.copy(), 0.01, 7))
    # In any order, and one point at a time: nothing is carried from one point to the next.
    assert np.array_equal(once[::-1], noise.smooth(points[::-1], 0.01, 7))
    assert np.array_equal(once[:5], np.concatenate([noise.smooth(points[i : i + 1], 0.01, 7) for i in range(5)]))
    other = noise.smooth(points, 0.01, 8)
    assert abs(np.corrcoef(once, other)[0, 1]) < 0.05


def test_the_hash_is_whole_numbers_all_the_way_and_so_the_same_everywhere():
    x = np.array([0.0, 1.0, -1.0, 12345.0, -98765.0])
    mixed = noise._hash(x, x[::-1], x * 3, 42)
    assert mixed.dtype == np.uint32
    # These five are what the mixing gives. A change to it would change every picture built from it.
    assert mixed.tolist() == [1550260023, 2092874584, 2262269483, 819933727, 4248486171]
    at = np.array([[0.0123, -0.0456, 0.0789], [0.2, 0.31, -0.07]])
    assert np.allclose(noise.smooth(at, 0.01, 7), [0.3802252115900897, -0.4771236465312547], atol=1e-12)
    # Well mixed: over many corners every bit is set about half the time.
    grid = np.arange(-40.0, 40.0)
    gx, gy, gz = (axis.ravel() for axis in np.meshgrid(grid, grid, grid[:10], indexing="ij"))
    bits = (noise._hash(gx, gy, gz, 3)[:, None] >> np.arange(32, dtype=np.uint32)) & 1
    assert np.abs(bits.mean(axis=0) - 0.5).max() < 0.02


def test_smooth_noise_lies_between_minus_one_and_one_about_nothing_and_changes_gently():
    points = scattered(40000)
    values = noise.smooth(points, 0.01, 3)
    assert -1 <= values.min() < -0.6 and 0.6 < values.max() <= 1
    assert abs(values.mean()) < 0.02 and 0.2 < values.std() < 0.45
    # A step of a hundredth of a cell changes it by a hundredth or so, and a step of many cells leaves nothing in common.
    near = noise.smooth(points + [0.0001, 0, 0], 0.01, 3)
    assert np.abs(near - values).max() < 0.04
    far = noise.smooth(points + [0.07, 0.03, -0.05], 0.01, 3)
    assert abs(np.corrcoef(values, far)[0, 1]) < 0.05
    # At a corner of the lattice the noise is the corner's own number, and it is level there.
    corner = np.array([[0.03, -0.02, 0.05]])
    step = np.array([[1e-5, 0, 0]])
    assert abs(noise.smooth(corner + step, 0.01, 3) - noise.smooth(corner - step, 0.01, 3)) < 1e-6


def test_it_does_not_line_up_with_its_lattice():
    # Along a straight line, the noise is no more alike one cell on than a quarter of the way to another line of corners.
    along = np.linspace(-0.2, 0.2, 4001)
    line = np.stack([along, np.full_like(along, 0.0123), np.full_like(along, -0.0456)], axis=1)
    values = noise.smooth(line, 0.01, 5)
    one_cell_on = np.corrcoef(values[:-100], values[100:])[0, 1]
    assert abs(one_cell_on) < 0.2


def test_fractal_noise_has_fine_detail_on_a_coarse_shape():
    points = scattered(30000)
    coarse = noise.smooth(points, 0.02, 9)
    layered = noise.fractal(points, 0.02, 9, layers=5)
    assert -1 <= layered.min() and layered.max() <= 1
    # It follows its first layer, and is rougher: a small step changes it more.
    assert np.corrcoef(coarse, layered)[0, 1] > 0.6
    step = [0.0005, 0, 0]
    rough = np.abs(noise.fractal(points + step, 0.02, 9, layers=5) - layered).mean()
    assert rough > 1.2 * np.abs(noise.smooth(points + step, 0.02, 9) - coarse).mean()
    assert np.array_equal(noise.fractal(points, 0.02, 9, layers=1), coarse)


def test_cells_scatter_one_point_to_a_cell():
    points = scattered(20000)
    nearest, second = noise.cells(points, 0.005, 11)
    assert (nearest >= 0).all() and (second >= nearest).all()
    # One point to a cell: the nearest is about half a cell away, never much more than one.
    assert 0.45 < nearest.mean() < 0.62 and nearest.max() < 1.3 and second.max() < 1.8
    # On the walls between two scattered points the two distances are the same: a net of fine lines.
    walls = (second - nearest) < 0.05
    assert 0.03 < walls.mean() < 0.2
    assert np.array_equal(nearest, noise.cells(points.copy(), 0.005, 11)[0])
    # Worked out in pieces or all at once, the same.
    few = noise.cells(points[:10], 0.005, 11)
    assert np.array_equal(few[0], nearest[:10]) and np.array_equal(few[1], second[:10])
