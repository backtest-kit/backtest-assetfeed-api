import {
  Launcher,
  listenError,
  Log,
  setConfig,
} from "backtest-kit";
import { errorData, getErrorMessage } from "functools-kit";

Launcher.run();


{
  setConfig({
    CC_LAUNCHER_CANDLE_CACHE_DEFAULT: false,
    CC_MAX_STOPLOSS_DISTANCE_PERCENT: 100,
    CC_PERCENT_FEE: 0.15,
    CC_PERCENT_SLIPPAGE: 0.5,
    CC_MIN_TAKEPROFIT_DISTANCE_PERCENT: 2,
  });
}


listenError((error) => {
  console.log(error);
  Log.debug("error", {
    error: errorData(error),
    message: getErrorMessage(error),
  });
});
