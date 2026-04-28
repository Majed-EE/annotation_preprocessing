import cv2
import numpy as np
import pyrealsense2 as rs
import time

record_seconds = 101  # <-- set T seconds
rec_sec=record_seconds
take=3
start_time = time.time()
# -----------------------------
# REALSENSE SETUP
# -----------------------------
pipeline = rs.pipeline()
config = rs.config()
config.enable_stream(rs.stream.color, 640,480, rs.format.bgr8,30)
config.enable_stream(rs.stream.depth, 640,480, rs.format.z16,30)

pipeline.start(config)
align = rs.align(rs.stream.color)

# -----------------------------
# ARUCO SETUP
# -----------------------------
aruco_dict = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)
detector = cv2.aruco.ArucoDetector(aruco_dict, cv2.aruco.DetectorParameters())

# -----------------------------
# VIDEO WRITERS
# -----------------------------
fourcc = cv2.VideoWriter_fourcc(*'mp4v')
fps = 30
w, h = 640, 480

out_rgb = cv2.VideoWriter(f"rgb_{rec_sec}_{take}.mp4", fourcc, fps, (w, h))
out_aruco = cv2.VideoWriter(f"aruco_{rec_sec}_{take}.mp4", fourcc, fps, (w, h))
out_depth = cv2.VideoWriter(f"depth_{rec_sec}_{take}.mp4", fourcc, fps, (w, h))
out_green = cv2.VideoWriter(f"green_{rec_sec}_{take}.mp4", fourcc, fps, (w, h))
out_grid = cv2.VideoWriter(f"grid_{rec_sec}_{take}.mp4", fourcc, fps, (w*2, h*2))

# Depth colorizer
colorizer = rs.colorizer()

try:
    while True:
        if time.time() - start_time > record_seconds:
            print("Recording finished")
            break
        frames = pipeline.wait_for_frames()
        frames = align.process(frames)

        color_frame = frames.get_color_frame()
        depth_frame = frames.get_depth_frame()
        if not color_frame or not depth_frame:
            continue

        rgb = np.asanyarray(color_frame.get_data())
        depth = np.asanyarray(depth_frame.get_data())

        # Make copies for each view
        rgb_view = rgb.copy()
        aruco_view = rgb.copy()
        depth_colormap = np.asanyarray(colorizer.colorize(depth_frame).get_data())
        depth_view = depth_colormap.copy()
        green_view = np.zeros_like(rgb)
        green_view[:] = (0,255,0)  # green background

        gray = cv2.cvtColor(rgb, cv2.COLOR_BGR2GRAY)
        corners, ids, _ = detector.detectMarkers(gray)

        if ids is not None:
            cv2.aruco.drawDetectedMarkers(aruco_view, corners, ids)

            for i in range(len(ids)):
                pts = corners[i][0]

                cx = int(np.mean(pts[:,0]))
                cy = int(np.mean(pts[:,1]))

                # depth value
                d = depth_frame.get_distance(cx, cy)

                # -----------------------------
                # DRAW ON ALL VIEWS
                # -----------------------------
                # magenta on aruco + depth
                cv2.circle(aruco_view, (cx,cy), 5, (255,0,255), -1)
                cv2.circle(depth_view, (cx,cy), 5, (255,0,255), -1)

                # green view: mark pixel in white
                cv2.circle(green_view, (cx,cy), 5, (255,255,255), -1)

                # optional text
                cv2.putText(aruco_view, f"{d:.2f}m", (cx+5,cy),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255,0,255), 2)

        # -----------------------------
        # WRITE INDIVIDUAL VIDEOS
        # -----------------------------
        out_rgb.write(rgb_view)
        out_aruco.write(aruco_view)
        out_depth.write(depth_view)
        out_green.write(green_view)

        # -----------------------------
        # CREATE GRID (2x2)
        # -----------------------------
        top = np.hstack((rgb_view, aruco_view))
        bottom = np.hstack((depth_view, green_view))
        grid = np.vstack((top, bottom))

        out_grid.write(grid)

        # Preview
        cv2.imshow("Grid", grid)

        if cv2.waitKey(1) & 0xFF == 27:
            break

finally:
    pipeline.stop()

    out_rgb.release()
    out_aruco.release()
    out_depth.release()
    out_green.release()
    out_grid.release()

    cv2.destroyAllWindows()