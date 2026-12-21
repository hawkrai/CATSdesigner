using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace LMPlatform.AdaptiveLearningCore.ExtendedAdaptivityAlgorithm.TestPreparatorBlock
{
	internal class MonitoringEstimater
	{
		private const double MATCH_FASTER_LIMIT = 0.5;
		private const double FASTER_LIMIT = 0.9;
		private const double EQUAL_LIMIT = 1.1;
		private const double SLOWER_LIMIT = 2;

		internal static MonitoringResult EstimateMonitoringTimes(int currentMonitoring, int monitoringByDefault)
		{
			if (monitoringByDefault <= 0)
			{
				return MonitoringResult.EQUAL;
			}

			var ratio = (double)Math.Max(currentMonitoring, 0) / monitoringByDefault;

			return ratio <= MATCH_FASTER_LIMIT ? MonitoringResult.MATCH_FASTER :
					ratio < FASTER_LIMIT ? MonitoringResult.FASTER :
						ratio <= EQUAL_LIMIT ? MonitoringResult.EQUAL :
							ratio < SLOWER_LIMIT ? MonitoringResult.SLOWER : MonitoringResult.MATCH_SLOWER;
		}
	}

	internal enum MonitoringResult 
	{
		MATCH_FASTER,
		FASTER,
		EQUAL,
		SLOWER,
		MATCH_SLOWER
	}
}
