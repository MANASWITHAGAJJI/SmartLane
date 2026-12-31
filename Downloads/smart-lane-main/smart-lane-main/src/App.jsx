import React, { useState, useRef, useEffect } from 'react';
import { Camera, Upload, Play, Square, AlertCircle, Car, Ambulance, TrafficCone, Clock, Activity } from 'lucide-react';
import {
  LANES, YELLOW_TIME, initialHistory, pickNextLane, greenTime, recordRelease,
  hasPendingAmbulance, shouldInterrupt
} from './scheduler';
import { detectVehicles } from './detector';

// While running, camera videos are checked again after this pause
const VIDEO_CHECK_PAUSE = 4000;

const BOX_COLORS = {
  cars: '#3b82f6', bikes: '#22c55e', buses: '#eab308',
  trucks: '#ef4444', autos: '#a855f7', ambulances: '#ffffff'
};

const noVehicles = () => ({
  vehicles: 0,
  ambulances: 0,
  breakdown: { cars: 0, bikes: 0, buses: 0, trucks: 0, autos: 0 },
  detections: []
});

export default function SmartTrafficSignal() {
  // Each lane holds { url, isVideo } once a photo or video is uploaded
  const [laneMedia, setLaneMedia] = useState({ north: null, south: null, east: null, west: null });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState(null);
  const [analysisResults, setAnalysisResults] = useState({
    north: noVehicles(), south: noVehicles(), east: noVehicles(), west: noVehicles()
  });
  const [activeSignal, setActiveSignal] = useState(null);
  const [signalTimer, setSignalTimer] = useState(0);
  const [simulationRunning, setSimulationRunning] = useState(false);
  // Which lanes were served or passed over. Kept across Stop/Start and new
  // analyses so a busy lane cannot win every time.
  const [history, setHistory] = useState(initialHistory);
  const allImagesUploaded = LANES.every(lane => laneMedia[lane]);
  const isAnalyzed = lane => laneMedia[lane] !== null && analysisResults[lane].media === laneMedia[lane];
  const allAnalyzed = LANES.every(isAnalyzed);
  const recommendedLane = allAnalyzed ? pickNextLane(analysisResults, history) : null;
  const mediaRefs = useRef({});
  const fileInputRefs = useRef({
    north: null,
    south: null,
    east: null,
    west: null
  });

  // Count the vehicles in every lane. A photo that was already counted is
  // skipped: it cannot have changed. Videos are counted from the current frame.
  const analyzeImages = async () => {
    setIsAnalyzing(true);
    setAnalysisError(null);
    try {
      for (const lane of LANES) {
        const media = laneMedia[lane];
        if (!media || (!media.isVideo && isAnalyzed(lane))) continue;
        const result = await detectVehicles(mediaRefs.current[lane]);
        setAnalysisResults(prev => ({ ...prev, [lane]: { ...result, media } }));
      }
    } catch (error) {
      console.error(error);
      setAnalysisError(`Could not count the vehicles: ${error.message}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleImageUpload = (lane, e) => {
    const file = e.target.files[0];
    e.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    if (laneMedia[lane]) URL.revokeObjectURL(laneMedia[lane].url);
    const media = { url: URL.createObjectURL(file), isVideo: file.type.startsWith('video/') };
    setLaneMedia(prev => ({ ...prev, [lane]: media }));
  };

  // Give the next lane its green signal, using the latest analysis results
  const releaseNextLane = () => {
    const lane = pickNextLane(analysisResults, history);
    if (!lane) {
      // No vehicles anywhere: keep the current green and check again later
      setSignalTimer(15);
      return;
    }

    setActiveSignal(lane);
    setSignalTimer(greenTime(analysisResults, history, lane));
    setHistory(recordRelease(analysisResults, history, lane));
  };

  const startSimulation = () => {
    if (!recommendedLane) return;
    setSimulationRunning(true);
    releaseNextLane();
  };

  const stopSimulation = () => {
    setSimulationRunning(false);
    setActiveSignal(null);
  };

  // Count down once per second, then move to the next lane
  useEffect(() => {
    if (!simulationRunning) return;
    const tick = setTimeout(() => {
      if (signalTimer > YELLOW_TIME && shouldInterrupt(analysisResults, history, activeSignal)) {
        setSignalTimer(YELLOW_TIME);
      } else if (signalTimer > 1) {
        setSignalTimer(signalTimer - 1);
      } else {
        releaseNextLane();
      }
    }, 1000);
    return () => clearTimeout(tick);
  });

  // Keep counting the vehicles in videos while the signals are running
  const hasVideo = LANES.some(lane => laneMedia[lane]?.isVideo);
  const analyzeRef = useRef(analyzeImages);
  useEffect(() => {
    analyzeRef.current = analyzeImages;
  });
  useEffect(() => {
    if (!simulationRunning || !hasVideo || isAnalyzing) return;
    const check = setTimeout(() => analyzeRef.current(), VIDEO_CHECK_PAUSE);
    return () => clearTimeout(check);
  }, [simulationRunning, hasVideo, isAnalyzing]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-blue-50 to-gray-100 p-4 md:p-8">
      {/* Header */}
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-r from-blue-500 to-purple-600 rounded-2xl mb-4 shadow-lg">
            <TrafficCone className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-gray-800 mb-3 bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
            Smart Adaptive Traffic Signal System
          </h1>
          <p className="text-gray-600 text-lg max-w-3xl mx-auto">
            AI-powered traffic management with real-time vehicle detection and adaptive signal timing
          </p>
        </div>

        {/* Stats Overview */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {Object.keys(analysisResults).map((lane) => (
            <div key={lane} className="bg-white rounded-2xl shadow-md p-4 transform hover:scale-105 transition-transform duration-200">
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{lane} Lane</div>
              <div className="flex items-center justify-between">
                <div className="text-center">
                  <div className="flex items-center gap-1">
                    <Car className="w-4 h-4 text-blue-500" />
                    <span className="text-xl font-bold text-gray-800">{analysisResults[lane].vehicles}</span>
                  </div>
                  <div className="text-xs text-gray-500 mt-1">Vehicles</div>
                </div>
                <div className="text-center">
                  <div className="flex items-center gap-1">
                    <Ambulance className="w-4 h-4 text-red-500" />
                    <span className={`text-xl font-bold ${analysisResults[lane].ambulances > 0 ? 'text-red-600' : 'text-gray-800'}`}>
                      {analysisResults[lane].ambulances}
                    </span>
                  </div>
                  <div className="text-xs text-gray-500 mt-1">Ambulances</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Main Dashboard */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column - Lane Controls */}
          <div className="lg:col-span-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[
                { direction: 'north', label: 'North', color: 'border-t-4 border-t-blue-500', gradient: 'from-blue-50 to-blue-100' },
                { direction: 'south', label: 'South', color: 'border-t-4 border-t-green-500', gradient: 'from-green-50 to-green-100' },
                { direction: 'east', label: 'East', color: 'border-t-4 border-t-yellow-500', gradient: 'from-yellow-50 to-yellow-100' },
                { direction: 'west', label: 'West', color: 'border-t-4 border-t-purple-500', gradient: 'from-purple-50 to-purple-100' }
              ].map(({ direction, label, color, gradient }) => (
                <div key={direction} className={`bg-white rounded-2xl shadow-lg overflow-hidden ${color} hover:shadow-xl transition-shadow duration-300`}>
                  <div className="p-6">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg bg-gradient-to-r ${gradient}`}>
                          <Camera className="w-5 h-5 text-gray-700" />
                        </div>
                        <div>
                          <h3 className="font-bold text-lg text-gray-800">{label} Lane</h3>
                          <div className={`text-xs font-medium px-2 py-1 rounded-full inline-block mt-1 ${
                            activeSignal === direction 
                              ? (analysisResults[direction].ambulances > 0 ? 'bg-blue-100 text-blue-800' : 'bg-green-100 text-green-800')
                              : 'bg-red-100 text-red-800'
                          }`}>
                            {activeSignal !== direction ? '🔴 RED' : signalTimer <= YELLOW_TIME ? '🟡 YELLOW' : '🟢 GREEN'}
                          </div>
                          {history.missedTurns[direction] > 0 && (
                            <div className="text-xs font-medium px-2 py-1 rounded-full inline-block mt-1 ml-2 bg-amber-100 text-amber-800">
                              Turns waited: {history.missedTurns[direction]}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Image Preview */}
                    <div className="mb-4">
                      <div className="border-2 border-dashed border-gray-300 rounded-xl overflow-hidden bg-gradient-to-br from-gray-50 to-gray-100">
                        {laneMedia[direction] ? (
                          <div className="relative h-48">
                            {laneMedia[direction].isVideo ? (
                              <video
                                ref={el => { mediaRefs.current[direction] = el; }}
                                src={laneMedia[direction].url}
                                className="w-full h-48 object-contain"
                                autoPlay loop muted playsInline
                              />
                            ) : (
                              <img
                                ref={el => { mediaRefs.current[direction] = el; }}
                                src={laneMedia[direction].url}
                                alt={`${label} lane`}
                                className="w-full h-48 object-contain"
                              />
                            )}
                            {/* Counted vehicles (a video has already moved on) */}
                            {!laneMedia[direction].isVideo && isAnalyzed(direction) && (
                              <svg
                                viewBox={`0 0 ${analysisResults[direction].width} ${analysisResults[direction].height}`}
                                className="absolute inset-0 w-full h-full pointer-events-none"
                              >
                                {analysisResults[direction].detections.map(({ type, box }, i) => (
                                  <rect
                                    key={i} x={box[0]} y={box[1]} width={box[2] - box[0]} height={box[3] - box[1]}
                                    fill="none" stroke={BOX_COLORS[type]} strokeWidth="1.5" vectorEffect="non-scaling-stroke"
                                  />
                                ))}
                              </svg>
                            )}
                          </div>
                        ) : (
                          <div className="h-48 flex flex-col items-center justify-center">
                            <div className="w-16 h-16 bg-gradient-to-r from-gray-200 to-gray-300 rounded-full flex items-center justify-center mb-3">
                              <Camera className="w-8 h-8 text-gray-500" />
                            </div>
                            <p className="text-gray-500 font-medium">No image uploaded</p>
                            <p className="text-gray-400 text-sm mt-1">Upload traffic image</p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Upload Button */}
                    <input
                      type="file"
                      ref={el => fileInputRefs.current[direction] = el}
                      onChange={(e) => handleImageUpload(direction, e)}
                      accept="image/*,video/*"
                      className="hidden"
                    />
                    
                    <button
                      onClick={() => fileInputRefs.current[direction].click()}
                      className="w-full bg-gradient-to-r from-gray-800 to-gray-900 text-white py-3 rounded-xl hover:from-gray-900 hover:to-black transition-all font-semibold flex items-center justify-center gap-2 shadow-md hover:shadow-lg"
                    >
                      <Upload className="w-5 h-5" />
                      {laneMedia[direction] ? 'Change Photo / Video' : 'Upload Photo / Video'}
                    </button>

                    {/* Lane Statistics */}
                    {laneMedia[direction] && !isAnalyzed(direction) && (
                      <p className="mt-4 text-center text-sm text-amber-600">
                        {isAnalyzing ? 'Counting vehicles...' : 'Not counted yet'}
                      </p>
                    )}
                    {isAnalyzed(direction) && (
                      <div className="mt-4 p-4 bg-gradient-to-r from-gray-50 to-white rounded-xl border border-gray-200">
                        <div className="grid grid-cols-2 gap-4 mb-3">
                          <div className="text-center p-3 bg-blue-50 rounded-lg">
                            <div className="flex items-center justify-center gap-2 mb-1">
                              <Car className="w-5 h-5 text-blue-600" />
                              <span className="text-2xl font-bold text-gray-800">{analysisResults[direction].vehicles}</span>
                            </div>
                            <div className="text-sm text-gray-600">Vehicles</div>
                          </div>
                          <div className="text-center p-3 bg-red-50 rounded-lg">
                            <div className="flex items-center justify-center gap-2 mb-1">
                              <Ambulance className="w-5 h-5 text-red-600" />
                              <span className={`text-2xl font-bold ${analysisResults[direction].ambulances > 0 ? 'text-red-600' : 'text-gray-800'}`}>
                                {analysisResults[direction].ambulances}
                              </span>
                            </div>
                            <div className="text-sm text-gray-600">Ambulances</div>
                          </div>
                        </div>
                        
                        {/* Vehicle Type Breakdown */}
                        {analysisResults[direction].vehicles > 0 && (
                          <div className="mt-3 bg-gray-50 rounded-lg p-3">
                            <div className="text-xs font-medium text-gray-600 mb-2">Vehicle Breakdown:</div>
                            <div className="grid grid-cols-3 gap-2">
                              <div className="flex items-center gap-1">
                                <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                                <span className="text-xs">Cars: {analysisResults[direction].breakdown?.cars || 0}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                <span className="text-xs">Bikes: {analysisResults[direction].breakdown?.bikes || 0}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <div className="w-2 h-2 bg-yellow-500 rounded-full"></div>
                                <span className="text-xs">Buses: {analysisResults[direction].breakdown?.buses || 0}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                                <span className="text-xs">Trucks: {analysisResults[direction].breakdown?.trucks || 0}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <div className="w-2 h-2 bg-purple-500 rounded-full"></div>
                                <span className="text-xs">Autos: {analysisResults[direction].breakdown?.autos || 0}</span>
                              </div>
                            </div>
                          </div>
                        )}
                        
                        {analysisResults[direction].ambulances > 0 && (
                          <div className="p-3 bg-gradient-to-r from-red-50 to-red-100 border border-red-200 rounded-lg mb-3">
                            <div className="flex items-center gap-2">
                              <AlertCircle className="w-5 h-5 text-red-600" />
                              <span className="font-semibold text-red-700">Emergency vehicle detected!</span>
                            </div>
                            <p className="text-sm text-red-600 mt-1">Priority lane for clearance</p>
                          </div>
                        )}

                        {activeSignal === direction && (
                          <div className="p-3 bg-gradient-to-r from-green-50 to-green-100 border border-green-200 rounded-lg">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <Activity className="w-5 h-5 text-green-600" />
                                <span className="font-semibold text-green-700">Signal Active</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <Clock className="w-4 h-4 text-green-600" />
                                <span className="text-xl font-bold text-green-800">{signalTimer}s</span>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column - Controls & Info */}
          <div className="space-y-8">
            {/* Control Panel */}
            <div className="bg-gradient-to-br from-white to-gray-50 rounded-2xl shadow-xl p-6 border border-gray-200">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg">
                  <Activity className="w-6 h-6 text-white" />
                </div>
                <h2 className="text-2xl font-bold text-gray-800">Control Panel</h2>
              </div>
              
              <div className="space-y-4">
                <button
                  onClick={analyzeImages}
                  disabled={!allImagesUploaded || isAnalyzing}
                  className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 text-white py-4 rounded-xl hover:from-purple-700 hover:to-indigo-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed font-semibold text-lg flex items-center justify-center gap-3 shadow-lg hover:shadow-xl"
                >
                  {isAnalyzing ? (
                    <>
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      Analyzing Images...
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-6 h-6" />
                      Analyze All Lanes
                    </>
                  )}
                </button>

                <div className="text-center text-sm text-gray-500 py-2">
                  {allImagesUploaded ? (
                    <span className="text-green-600 font-medium">✅ All lanes ready for analysis</span>
                  ) : (
                    <span className="text-amber-600">⚠️ Upload a photo or video for all 4 lanes first</span>
                  )}
                </div>

                {analysisError && (
                  <p className="text-center text-sm text-red-600 font-medium">{analysisError}</p>
                )}
                {allAnalyzed && !recommendedLane && (
                  <p className="text-center text-sm text-gray-600">No vehicles found in any lane</p>
                )}

                {!simulationRunning ? (
                  <button
                    onClick={startSimulation}
                    disabled={!recommendedLane}
                    className="w-full bg-gradient-to-r from-green-500 to-emerald-600 text-white py-4 rounded-xl hover:from-green-600 hover:to-emerald-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed font-semibold text-lg flex items-center justify-center gap-3 shadow-lg hover:shadow-xl"
                  >
                    <Play className="w-6 h-6" />
                    Start Adaptive Signals
                  </button>
                ) : (
                  <button
                    onClick={stopSimulation}
                    className="w-full bg-gradient-to-r from-red-500 to-rose-600 text-white py-4 rounded-xl hover:from-red-600 hover:to-rose-700 transition-all font-semibold text-lg flex items-center justify-center gap-3 shadow-lg hover:shadow-xl"
                  >
                    <Square className="w-6 h-6" />
                    Stop Simulation
                  </button>
                )}

                {simulationRunning && (
                  <div className="p-5 bg-gradient-to-r from-blue-50 to-indigo-50 border-2 border-blue-200 rounded-xl">
                    <div className="text-center">
                      <div className="text-sm text-blue-600 font-medium mb-2">ACTIVE SIGNAL</div>
                      <div className="text-4xl font-bold text-blue-800 uppercase mb-2">{activeSignal}</div>
                      <div className="text-5xl font-bold text-blue-900 animate-pulse">{signalTimer}</div>
                      <div className="text-sm text-blue-600 mt-2">seconds remaining</div>
                    </div>
                  </div>
                )}
              </div>

              {recommendedLane && !simulationRunning && (
                <div className="mt-6 p-5 bg-gradient-to-r from-purple-50 to-pink-50 border-2 border-purple-300 rounded-xl animate-pulse">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="p-2 bg-gradient-to-r from-purple-500 to-pink-500 rounded-lg">
                      <AlertCircle className="w-5 h-5 text-white" />
                    </div>
                    <span className="font-bold text-purple-800 text-lg">Priority Recommendation</span>
                  </div>
                  <p className="text-gray-800">
                    Release <span className="font-bold text-xl text-purple-700 uppercase">{recommendedLane}</span> lane next
                    {hasPendingAmbulance(analysisResults, history, recommendedLane) && (
                      <span className="ml-2 text-red-600 font-bold flex items-center gap-2 mt-2">
                        <Ambulance className="w-5 h-5" />
                        EMERGENCY VEHICLE DETECTED - HIGHEST PRIORITY!
                      </span>
                    )}
                  </p>
                </div>
              )}
            </div>

            {/* How It Works */}
            <div className="bg-gradient-to-br from-white to-gray-50 rounded-2xl shadow-xl p-6 border border-gray-200">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 bg-gradient-to-r from-amber-500 to-orange-600 rounded-lg">
                  <TrafficCone className="w-6 h-6 text-white" />
                </div>
                <h2 className="text-2xl font-bold text-gray-800">How It Works</h2>
              </div>
              
              <div className="space-y-4">
                {[
                  { step: '1', title: 'Upload Images', desc: 'Upload a traffic photo or video for each of the 4 directions', color: 'from-blue-500 to-cyan-500' },
                  { step: '2', title: 'AI Analysis', desc: 'A detection model finds and counts cars, bikes, buses, trucks, autos and ambulances', color: 'from-purple-500 to-pink-500' },
                  { step: '3', title: 'Priority Logic', desc: 'Ambulances first, then busiest lanes. Waiting lanes gain priority each turn, so none is stuck on red', color: 'from-green-500 to-emerald-500' },
                  { step: '4', title: 'Adaptive Timing', desc: 'Green lasts 15-60s, based on how many vehicles there are and how big they are', color: 'from-amber-500 to-orange-500' }
                ].map(({ step, title, desc, color }) => (
                  <div key={step} className="flex items-start gap-4 p-3 hover:bg-gray-50 rounded-xl transition-colors">
                    <div className={`w-10 h-10 bg-gradient-to-r ${color} rounded-lg flex items-center justify-center flex-shrink-0`}>
                      <span className="text-white font-bold">{step}</span>
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-800 mb-1">{title}</h3>
                      <p className="text-sm text-gray-600">{desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-10 pt-6 border-t border-gray-200 text-center text-gray-500 text-sm">
          <p className="mb-2">🚦 Smart Traffic Signal System • AI-Powered Traffic Management Simulation</p>
          <p>Upload traffic images → Analyze → Start simulation to see adaptive signal control in action</p>
        </div>
      </div>
    </div>
  );
}