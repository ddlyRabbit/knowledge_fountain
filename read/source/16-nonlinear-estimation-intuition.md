# Nonlinear estimation: the EKF and the UKF on the same problem

A cart rolls along a straight track at about 1 m/s. The only sensor is a radio beacon that sits 1 metre to the side of the track at the 5 m mark, and it reports the straight-line range to the cart every 0.1 s, with about 5 cm of noise. From those ranges alone you want the cart's position and speed.

The motion is linear: next position equals position plus speed times the time step. The measurement is not. Range is `sqrt((p - 5)² + 1²)`, a curve with a valley at the beacon. A Kalman filter assumes every function is a straight line, so it cannot use this measurement directly. This lesson builds the two standard fixes, the extended Kalman filter (EKF) and the unscented Kalman filter (UKF), runs them on the same noisy data, and shows where each one is honest and where it misleads you.

## The Kalman filter in one table

Day 15 covered the linear filter. Both nonlinear filters keep its structure: an estimate `x` with covariance `P`, a prediction step and an update step.

| Step | Linear Kalman filter | What changes when h(x) is curved |
| --- | --- | --- |
| Predict | `x = F x`, `P = F P Fᵀ + Q` | Nothing here: the motion model is linear. |
| Predicted measurement | `ẑ = H x` | `ẑ = h(x)`? Only approximately. |
| Innovation variance | `S = H P Hᵀ + R` | Needs the spread of h over the uncertainty in x. |
| Gain and update | `K = P Hᵀ / S`, `x += K (z − ẑ)`, `P −= K S Kᵀ` | Same formula once ẑ, S and the cross-covariance `P Hᵀ` are known. |

So the whole question is how to push a Gaussian belief through a curved function and get a mean, a variance and a cross-covariance back.

## Two ways to push a Gaussian through a curve

```text
 range r
   |\                       /     EKF: replace the curve with its tangent
   | \                     /           line at the current estimate
   |  \                   /
   |   \                 /       UKF: send a few chosen sample points
   |    `.__         __.'             (sigma points) through the real
   |        `-.___.-'                 curve, then fit a Gaussian again
   +---------------------------- p
                5 m: beacon, r = 1 m
```

The **EKF** linearises. It evaluates the Jacobian of `h` at the current estimate, here `H = [(p − 5) / r, 0]`, and then runs the ordinary Kalman update with that `H`. It is cheap and usually works when the uncertainty is small compared with how quickly the curve bends. You must derive the Jacobian by hand or with a tool, and a wrong sign in it is one of the most common filter bugs.

The **UKF** samples. For an n-dimensional state it picks 2n + 1 *sigma points*: the mean, plus points spread along each column of a matrix square root of `P`. Each point goes through the real `h`. A weighted mean and weighted spread of the results give `ẑ`, `S` and the cross-covariance. No derivatives are needed, and it captures some of the curvature the tangent ignores. The cost is 2n + 1 evaluations of `h` and a Cholesky factorisation at every step.

## Build both filters

The program below is plain C++20 with fixed-size `std::array` matrices, so it needs no libraries. Both filters share the prediction and the final gain step, so the only difference between them is how they compute `ẑ`, `S` and `Pxz`. The noise comes from a small hand-written generator so that every compiler prints the same numbers.

Save as `filters.cpp`:

```cpp
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>

// State: position p (m) and velocity v (m/s) of a cart on a straight track.
using Vec = std::array<double, 2>;
using Mat = std::array<std::array<double, 2>, 2>;

constexpr double dt = 0.1;           // s
constexpr double beacon_x = 5.0;     // m, beacon beside the track...
constexpr double beacon_h = 1.0;     // ...and 1 m away from it
constexpr double sigma_r = 0.05;     // m, range noise
constexpr double R = sigma_r * sigma_r;
constexpr double q = 0.05;           // process noise intensity

double h(const Vec& x) {             // nonlinear measurement: range
    const double d = x[0] - beacon_x;
    return std::sqrt(d * d + beacon_h * beacon_h);
}

// Shared linear prediction (constant velocity). For a linear model the
// UKF's prediction gives exactly this result, so both filters use it.
void predict(Vec& x, Mat& P) {
    x = {x[0] + dt * x[1], x[1]};
    const Mat F{{{1, dt}, {0, 1}}};
    Mat FP{};
    for (int i = 0; i < 2; ++i)
        for (int j = 0; j < 2; ++j)
            FP[i][j] = F[i][0] * P[0][j] + F[i][1] * P[1][j];
    for (int i = 0; i < 2; ++i)
        for (int j = 0; j < 2; ++j)
            P[i][j] = FP[i][0] * F[j][0] + FP[i][1] * F[j][1];
    const double dt2 = dt * dt, dt3 = dt2 * dt;
    P[0][0] += q * dt3 / 3; P[0][1] += q * dt2 / 2;
    P[1][0] += q * dt2 / 2; P[1][1] += q * dt;
}

// Scalar-measurement update, shared by both filters once they have
// the predicted measurement, its variance S and cross-covariance Pxz.
void update(Vec& x, Mat& P, double z, double z_pred, double S, const Vec& Pxz) {
    const Vec K{Pxz[0] / S, Pxz[1] / S};
    const double innovation = z - z_pred;
    x[0] += K[0] * innovation;
    x[1] += K[1] * innovation;
    for (int i = 0; i < 2; ++i)
        for (int j = 0; j < 2; ++j)
            P[i][j] -= K[i] * S * K[j];
}

void ekf_update(Vec& x, Mat& P, double z) {
    const double r = h(x);
    const Vec H{(x[0] - beacon_x) / r, 0.0};      // Jacobian of h at x
    const Vec PHt{P[0][0] * H[0] + P[0][1] * H[1],
                  P[1][0] * H[0] + P[1][1] * H[1]};
    const double S = H[0] * PHt[0] + H[1] * PHt[1] + R;
    update(x, P, z, r, S, PHt);
}

void ukf_update(Vec& x, Mat& P, double z) {
    constexpr int n = 2;
    constexpr double alpha = 1.0, beta = 2.0, kappa = 1.0;
    constexpr double lambda = alpha * alpha * (n + kappa) - n;
    // Cholesky factor L of (n + lambda) P, so L * L^T = (n + lambda) P.
    const double a = (n + lambda) * P[0][0];
    const double b = (n + lambda) * P[1][0];
    const double c = (n + lambda) * P[1][1];
    const double l00 = std::sqrt(a), l10 = b / l00;
    const double l11 = std::sqrt(c - l10 * l10);
    const std::array<Vec, 2 * n + 1> sigma{{
        x,
        {x[0] + l00, x[1] + l10}, {x[0], x[1] + l11},
        {x[0] - l00, x[1] - l10}, {x[0], x[1] - l11},
    }};
    const double w0m = lambda / (n + lambda);
    const double w0c = w0m + (1 - alpha * alpha + beta);
    const double wi = 1.0 / (2 * (n + lambda));

    std::array<double, 2 * n + 1> zs{};
    double z_pred = 0;
    for (std::size_t i = 0; i < sigma.size(); ++i) {
        zs[i] = h(sigma[i]);
        z_pred += (i == 0 ? w0m : wi) * zs[i];
    }
    double S = R;
    Vec Pxz{0, 0};
    for (std::size_t i = 0; i < sigma.size(); ++i) {
        const double w = i == 0 ? w0c : wi;
        const double dz = zs[i] - z_pred;
        S += w * dz * dz;
        Pxz[0] += w * (sigma[i][0] - x[0]) * dz;
        Pxz[1] += w * (sigma[i][1] - x[1]) * dz;
    }
    update(x, P, z, z_pred, S, Pxz);
}

// Small portable noise source, so every compiler prints the same table.
struct Noise {
    std::uint64_t s = 0x9E3779B97F4A7C15ull;
    double uniform() {                       // (0, 1)
        s ^= s << 13; s ^= s >> 7; s ^= s << 17;
        return ((s >> 11) + 0.5) * (1.0 / 9007199254740992.0);
    }
    double gauss() {                         // Box-Muller, mean 0, sd 1
        const double u1 = uniform(), u2 = uniform();
        return std::sqrt(-2 * std::log(u1)) * std::cos(6.283185307179586 * u2);
    }
};

struct Result { double rms; int outside_2sd; double final_p; };

Result run(Vec x0, Mat P0, bool use_ukf) {
    Noise noise;                             // same noise for both filters
    Vec truth{0.0, 1.0};
    Vec x = x0; Mat P = P0;
    double sq = 0; int outside = 0;
    for (int k = 1; k <= 100; ++k) {
        truth = {truth[0] + dt * truth[1], truth[1]};
        const double z = h(truth) + sigma_r * noise.gauss();
        predict(x, P);
        use_ukf ? ukf_update(x, P, z) : ekf_update(x, P, z);
        const double e = x[0] - truth[0];
        sq += e * e;
        if (std::abs(e) > 2 * std::sqrt(P[0][0])) ++outside;
    }
    return {std::sqrt(sq / 100), outside, x[0]};
}

int main() {
    struct Case { const char* name; Vec x0; Mat P0; };
    const Case cases[] = {
        {"good start", {0.5, 0.5}, {{{1, 0}, {0, 1}}}},
        {"poor start", {4.0, 1.0}, {{{16, 0}, {0, 1}}}},
        {"wrong side", {6.0, 1.0}, {{{16, 0}, {0, 1}}}},
    };
    std::printf("%-11s %-4s %9s %13s %9s\n",
                "case", "", "RMS (m)", "outside 2 sd", "final p");
    for (const auto& c : cases)
        for (bool ukf : {false, true}) {
            const Result r = run(c.x0, c.P0, ukf);
            std::printf("%-11s %-4s %9.3f %10d/100 %9.3f\n",
                        c.name, ukf ? "UKF" : "EKF", r.rms, r.outside_2sd, r.final_p);
        }
}
```

```sh
g++ -std=c++20 -O2 -Wall -Wextra -Wpedantic filters.cpp -o filters
./filters
```

Expected output (GCC and Clang print the same table):

```text
case               RMS (m)  outside 2 sd   final p
good start  EKF      0.032          0/100    10.011
good start  UKF      0.034          0/100    10.011
poor start  EKF      0.154         11/100    10.011
poor start  UKF      0.755          1/100    10.011
wrong side  EKF      5.780         97/100    -0.011
wrong side  UKF      5.613         94/100    -0.011
```

The true final position is 10.0 m. "Outside 2 sd" counts the steps where the real error was larger than twice the standard deviation the filter claimed. A filter that is honest about its uncertainty should land outside about 5 times in 100.

## Read the table like an engineer

**Good start.** The first guess is 0.5 m off with a standard deviation of 1 m. Over that range the curve is close to straight, so the two filters agree to the millimetre. This is the usual case, and it is why the EKF is so widely used: when it works, it is just as good and cheaper.

**Poor start.** The first guess is 4 m off with a standard deviation of 4 m, so the uncertainty spans the beacon's valley. The EKF converges faster here, but it is **overconfident**: 11 of 100 errors fall outside its claimed 2-sigma band. The UKF is slower to settle, because its sigma points land on both sides of the beacon and correctly report that the range cannot tell those sides apart yet. But its uncertainty is honest. Downstream code, such as a planner or a safety monitor, trusts `P`, so an overconfident filter is often more dangerous than a slow one.

**Wrong side.** The first guess is 6 m, on the far side of the beacon. Range is symmetric about the beacon, so a cart at 0 m moving forwards gives exactly the same readings as a cart at 10 m moving backwards. Both filters lock onto that mirror track and confidently finish near 0 m. No Gaussian filter can fix this, because the true belief has two separate peaks. A more informative prior, a second beacon, or a direction measurement can disambiguate the hypotheses. A particle filter can preserve multiple hypotheses until such evidence arrives; it cannot resolve indistinguishable tracks on its own.

## Habits that keep a filter honest

- **Check the Jacobian numerically.** Compare it with `(h(x + ε) − h(x − ε)) / 2ε` in a unit test. This catches most EKF bugs in minutes.
- **Keep P symmetric and positive.** `P −= K S Kᵀ` is the simple form used here. Long-running filters often use the Joseph form, `(I − K H) P (I − K H)ᵀ + K R Kᵀ`, because it stays positive under rounding error. If the UKF's Cholesky factorisation fails, `P` has lost that property.
- **Watch the innovations.** In a healthy filter, `(z − ẑ)² / S` averages about 1. Values far above 1 mean the filter is overconfident or the model is wrong.
- **Tune the sigma-point spread on purpose.** This example uses α = 1, β = 2, κ = 1, which suits a 2-state problem. Published defaults such as α = 0.001 give very large negative centre weights and can make `S` negative in small problems.
- **Angles and attitude.** Wrap angle innovations to [−π, π]. A 3D attitude is not a vector, so drone and VIO filters estimate a small *error* rotation next to a quaternion (the error-state EKF) instead of putting quaternion components directly in `x`.

## Where this leads

A visual-inertial odometry filter on a drone uses the same two steps. The IMU drives a nonlinear prediction of position, velocity, attitude and sensor biases, and camera features supply nonlinear measurement updates. Systems such as the MSCKF are error-state EKFs at heart. The lesson from this cart carries over directly: check the Jacobians, watch whether the uncertainty is honest, and ask whether the true belief might have more than one peak.

## Retrieval prompts

1. Both filters gave the same result from the good start. What property of the problem made that happen?
2. From the poor start, the EKF had the lower RMS error. Why might you still prefer the UKF in a robot?
3. Why does neither filter recover from the wrong-side start, and what would fix it?

## Answers

1. The uncertainty was small compared with the curvature of the range function, so the tangent line was an accurate stand-in for the curve, and linearising lost almost nothing.
2. The EKF's covariance claimed more certainty than it had, with 11 of 100 errors outside 2 sigma. Anything that relies on `P`, such as gating, planning margins or fault detection, would be misled. The UKF's uncertainty matched its real error.
3. Range from a single beacon cannot tell the two sides apart, so the true belief has two peaks, and a single Gaussian can only describe one. A filter that represents multiple hypotheses, such as a particle filter, can keep both modes. It cannot distinguish them from identical measurements alone; a suitably placed second beacon, known travel direction or informative prior can supply the missing information.

## References

- Roger Labbe, [Kalman and Bayesian Filters in Python](https://github.com/rlabbe/Kalman-and-Bayesian-Filters-in-Python), chapters 10 (UKF) and 11 (EKF), free and interactive.
- Eric Wan and Rudolph van der Merwe, [The Unscented Kalman Filter for Nonlinear Estimation](https://doi.org/10.1109/ASSPCC.2000.882463), 2000.
- Joan Solà, [Quaternion kinematics for the error-state Kalman filter](https://arxiv.org/abs/1711.02508), for attitude in drone and VIO filters.
